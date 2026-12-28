from datetime import date
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, func
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import require_roles
from ..models import (Leave, Substitution, SubstitutionBalance, Query as QueryRow, User,
                      FACULTY, HOD, STUDENT, LEAVE_STATUSES, SUB_STATUSES, QUERY_STATUSES, QUERY_CATEGORIES)

router = APIRouter(prefix="/api/reports", tags=["reports"])


def _counts(db: Session, column, keys) -> dict:
    found = dict(db.execute(select(column, func.count()).group_by(column)).all())
    return {k: found.get(k, 0) for k in keys}


@router.get("/summary")
def summary(db: Session = Depends(get_db), _=Depends(require_roles(HOD))):
    users = _counts(db, User.role, (STUDENT, FACULTY, HOD))
    leaves = _counts(db, Leave.status, LEAVE_STATUSES)
    subs = _counts(db, Substitution.status, SUB_STATUSES)
    queries = _counts(db, QueryRow.status, QUERY_STATUSES)
    categories = _counts(db, QueryRow.category, QUERY_CATEGORIES)
    upcoming = db.scalar(select(func.count()).select_from(Leave).where(
        Leave.status == "APPROVED", Leave.end_date >= date.today())) or 0
    return {
        "users": users, "leaves": leaves, "substitutions": subs,
        "queries": queries, "query_categories": categories,
        "attention": {                      # what needs the HOD now
            "pending_leaves": leaves["PENDING"],
            "proposed_substitutions": subs["PROPOSED"],
            "unassigned_substitutions": subs["UNASSIGNED"],
            "open_queries": queries["SUBMITTED"] + queries["IN_PROGRESS"],
            "upcoming_approved_leaves": upcoming,
        },
    }


@router.get("/faculty-workload")
def faculty_workload(date_from: date | None = None, date_to: date | None = None,
                     db: Session = Depends(get_db), _=Depends(require_roles(HOD))):
    if date_from and date_to and date_from > date_to:
        raise HTTPException(422, "date_from cannot be after date_to")
    faculty = db.scalars(select(User).where(User.role == FACULTY).order_by(User.name)).all()
    rows = {f.id: {"faculty_id": f.id, "name": f.name, "department": f.department,
                   "leaves_approved": 0, "leave_days": 0, "lectures_missed": 0,
                   "duties_covered": 0, "owes_total": 0, "owed_to_them": 0} for f in faculty}

    leave_stmt = select(Leave).where(Leave.status == "APPROVED")
    sub_stmt = select(Substitution).where(Substitution.status != "CANCELLED")
    if date_from:
        leave_stmt = leave_stmt.where(Leave.end_date >= date_from)
        sub_stmt = sub_stmt.where(Substitution.date >= date_from)
    if date_to:
        leave_stmt = leave_stmt.where(Leave.start_date <= date_to)
        sub_stmt = sub_stmt.where(Substitution.date <= date_to)

    for lv in db.scalars(leave_stmt):
        r = rows.get(lv.faculty_id)
        if r is None:
            continue
        start = max(lv.start_date, date_from) if date_from else lv.start_date
        end = min(lv.end_date, date_to) if date_to else lv.end_date
        r["leaves_approved"] += 1
        r["leave_days"] += (end - start).days + 1       # calendar days inside the range
    for sb in db.scalars(sub_stmt):
        if sb.absent_faculty_id in rows:
            rows[sb.absent_faculty_id]["lectures_missed"] += 1
        if sb.status == "CONFIRMED" and sb.substitute_id in rows:
            rows[sb.substitute_id]["duties_covered"] += 1
    for b in db.scalars(select(SubstitutionBalance).where(SubstitutionBalance.count > 0)):
        if b.owed_by_id in rows:
            rows[b.owed_by_id]["owes_total"] += b.count
        if b.owed_to_id in rows:
            rows[b.owed_to_id]["owed_to_them"] += b.count
    return list(rows.values())
