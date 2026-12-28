from datetime import date
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, func
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import get_current_user, require_roles, resolve_department
from ..models import (Leave, Substitution, SubstitutionBalance, Query as QueryRow, User,
                      Subject, TimetableSlot, FacultyProfile, AttendanceRecord, AcademicEvent,
                      FACULTY, HOD, STUDENT, SUPER_ADMIN,
                      LEAVE_STATUSES, SUB_STATUSES, QUERY_STATUSES, QUERY_CATEGORIES)

router = APIRouter(prefix="/api/reports", tags=["reports"])


def _counts(db: Session, stmt, keys) -> dict:
    found = dict(db.execute(stmt).all())
    return {k: found.get(k, 0) for k in keys}


@router.get("/summary")
def summary(department: str | None = None, db: Session = Depends(get_db),
            actor: User = Depends(require_roles(HOD, SUPER_ADMIN))):
    dept = resolve_department(actor, department)
    if dept:
        users = _counts(db, select(User.role, func.count()).where(User.department == dept).group_by(User.role), (STUDENT, FACULTY, HOD))
        leaves = _counts(db, select(Leave.status, func.count()).join(User, User.id == Leave.faculty_id).where(User.department == dept).group_by(Leave.status), LEAVE_STATUSES)
        subs = _counts(db, select(Substitution.status, func.count()).join(User, User.id == Substitution.absent_faculty_id).where(User.department == dept).group_by(Substitution.status), SUB_STATUSES)
        queries = _counts(db, select(QueryRow.status, func.count()).join(User, User.id == QueryRow.student_id).where(User.department == dept).group_by(QueryRow.status), QUERY_STATUSES)
        categories = _counts(db, select(QueryRow.category, func.count()).join(User, User.id == QueryRow.student_id).where(User.department == dept).group_by(QueryRow.category), QUERY_CATEGORIES)
        upcoming = db.scalar(select(func.count()).select_from(Leave).join(User, User.id == Leave.faculty_id).where(
            User.department == dept, Leave.status == "APPROVED", Leave.end_date >= date.today())) or 0
    else:
        users = _counts(db, select(User.role, func.count()).group_by(User.role), (STUDENT, FACULTY, HOD))
        leaves = _counts(db, select(Leave.status, func.count()).group_by(Leave.status), LEAVE_STATUSES)
        subs = _counts(db, select(Substitution.status, func.count()).group_by(Substitution.status), SUB_STATUSES)
        queries = _counts(db, select(QueryRow.status, func.count()).group_by(QueryRow.status), QUERY_STATUSES)
        categories = _counts(db, select(QueryRow.category, func.count()).group_by(QueryRow.category), QUERY_CATEGORIES)
        upcoming = db.scalar(select(func.count()).select_from(Leave).where(
            Leave.status == "APPROVED", Leave.end_date >= date.today())) or 0

    return {
        "users": users, "leaves": leaves, "substitutions": subs,
        "queries": queries, "query_categories": categories,
        "attention": {
            "pending_leaves": leaves["PENDING"],
            "proposed_substitutions": subs["PROPOSED"],
            "unassigned_substitutions": subs["UNASSIGNED"],
            "open_queries": queries["SUBMITTED"] + queries["IN_PROGRESS"],
            "upcoming_approved_leaves": upcoming,
        },
    }


@router.get("/faculty-workload")
def faculty_workload(date_from: date | None = None, date_to: date | None = None,
                     department: str | None = None,
                     db: Session = Depends(get_db),
                     actor: User = Depends(require_roles(HOD, SUPER_ADMIN))):
    if date_from and date_to and date_from > date_to:
        raise HTTPException(422, "date_from cannot be after date_to")
    dept = resolve_department(actor, department)
    f_stmt = select(User).where(User.role == FACULTY).order_by(User.name)
    if dept:
        f_stmt = f_stmt.where(User.department == dept)
    faculty = db.scalars(f_stmt).all()
    rows = {f.id: {"faculty_id": f.id, "name": f.name, "department": f.department,
                   "leaves_approved": 0, "leave_days": 0, "lectures_missed": 0,
                   "duties_covered": 0, "owes_total": 0, "owed_to_them": 0,
                   "teaching_hours": 0, "subjects_count": 0} for f in faculty}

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
        r["leave_days"] += (end - start).days + 1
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

    subj_sets: dict[int, set[int]] = {fid: set() for fid in rows}
    for sl in db.scalars(select(TimetableSlot)):
        if sl.faculty_id in rows:
            rows[sl.faculty_id]["teaching_hours"] += 1
            subj_sets[sl.faculty_id].add(sl.subject_id)
    for fid, r in rows.items():
        r["subjects_count"] = len(subj_sets[fid])
    return list(rows.values())


@router.get("/departments")
def department_stats(department: str | None = None, db: Session = Depends(get_db),
                     actor: User = Depends(require_roles(HOD, SUPER_ADMIN))):
    """HOD sees only their own department's stats; Super Admin sees all departments."""
    dept_scope = resolve_department(actor, department)
    today = date.today()
    users = db.scalars(select(User)).all()
    subjects = db.scalars(select(Subject)).all()
    slots = db.scalars(select(TimetableSlot)).all()
    leaves = db.scalars(select(Leave)).all()

    dept_map: dict[str, dict] = {}

    def ensure(name: str | None):
        key = (name or "Unassigned").strip() or "Unassigned"
        if key not in dept_map:
            dept_map[key] = {
                "department": key,
                "faculty_count": 0,
                "student_count": 0,
                "subject_count": 0,
                "weekly_hours": 0,
                "on_leave_today": 0,
                "pending_leaves": 0,
            }
        return dept_map[key]

    user_dept = {}
    for u in users:
        if u.role == SUPER_ADMIN:
            continue
        user_dept[u.id] = (u.department or "Unassigned").strip() or "Unassigned"
        d = ensure(u.department)
        if u.role == FACULTY:
            d["faculty_count"] += 1
        elif u.role == STUDENT:
            d["student_count"] += 1

    for s in subjects:
        ensure(s.department)["subject_count"] += 1

    for sl in slots:
        dept = user_dept.get(sl.faculty_id, "Unassigned")
        ensure(dept)["weekly_hours"] += 1

    on_leave_ids = set()
    for lv in leaves:
        dept = user_dept.get(lv.faculty_id, "Unassigned")
        if lv.status == "PENDING":
            ensure(dept)["pending_leaves"] += 1
        if lv.status == "APPROVED" and lv.start_date <= today <= lv.end_date:
            on_leave_ids.add(lv.faculty_id)

    for fid in on_leave_ids:
        ensure(user_dept.get(fid))["on_leave_today"] += 1

    items = sorted(dept_map.values(), key=lambda x: x["department"])
    if dept_scope:
        items = [x for x in items if x["department"].lower() == dept_scope.lower()]
    return items


@router.get("/faculty-directory")
def faculty_directory(department: str | None = None, db: Session = Depends(get_db),
                      user: User = Depends(get_current_user)):
    """Faculty see ONLY their own profile; HOD sees ONLY their department; Super Admin sees all."""
    if user.role not in (FACULTY, HOD, SUPER_ADMIN):
        raise HTTPException(403, "Not allowed for your role")
    dept = resolve_department(user, department)
    today = date.today()
    stmt = select(User).where(User.role == FACULTY).order_by(User.department, User.name)
    if user.role == FACULTY:
        stmt = stmt.where(User.id == user.id)
    elif dept:
        stmt = stmt.where(User.department == dept)
    faculty = db.scalars(stmt).all()

    profiles = {p.user_id: p for p in db.scalars(select(FacultyProfile)).all()}
    subjects = {s.id: s for s in db.scalars(select(Subject)).all()}
    slots = db.scalars(select(TimetableSlot)).all()
    leaves = db.scalars(select(Leave).where(Leave.status.in_(("APPROVED", "PENDING")))).all()
    attendance = db.scalars(select(AttendanceRecord)).all()

    hours: dict[int, int] = {}
    fac_subjects: dict[int, set[str]] = {}
    for sl in slots:
        hours[sl.faculty_id] = hours.get(sl.faculty_id, 0) + 1
        subj = subjects.get(sl.subject_id)
        if subj:
            fac_subjects.setdefault(sl.faculty_id, set()).add(f"{subj.code} · {subj.name}")

    on_leave_today = {
        lv.faculty_id for lv in leaves
        if lv.status == "APPROVED" and lv.start_date <= today <= lv.end_date
    }
    pending_leave_count: dict[int, int] = {}
    for lv in leaves:
        if lv.status == "PENDING":
            pending_leave_count[lv.faculty_id] = pending_leave_count.get(lv.faculty_id, 0) + 1

    att_present: dict[int, int] = {}
    att_total: dict[int, int] = {}
    for a in attendance:
        att_total[a.faculty_id] = att_total.get(a.faculty_id, 0) + 1
        if a.status == "PRESENT":
            att_present[a.faculty_id] = att_present.get(a.faculty_id, 0) + 1

    out = []
    for f in faculty:
        p = profiles.get(f.id)
        total_att = att_total.get(f.id, 0)
        present_att = att_present.get(f.id, 0)
        out.append({
            "id": f.id,
            "name": f.name,
            "email": f.email,
            "department": f.department,
            "designation": p.designation if p else None,
            "qualification": p.qualification if p else None,
            "specialization": p.specialization if p else None,
            "office_room": p.office_room if p else None,
            "phone": p.phone if p else None,
            "is_demo": bool(p.is_demo) if p else False,
            "weekly_hours": hours.get(f.id, 0),
            "subjects": sorted(fac_subjects.get(f.id, set())),
            "availability": "ON_LEAVE" if f.id in on_leave_today else "AVAILABLE",
            "pending_leaves": pending_leave_count.get(f.id, 0),
            "attendance_rate": round((present_att / total_att) * 100) if total_att > 0 else None,
            "attendance_days": total_att,
        })
    return out


@router.get("/activity")
def recent_activity(limit: int = 12, department: str | None = None,
                    db: Session = Depends(get_db),
                    actor: User = Depends(require_roles(HOD, SUPER_ADMIN))):
    """Recent activity feed scoped strictly to caller's department (all for Super Admin)."""
    dept = resolve_department(actor, department)
    items = []
    lv_stmt = select(Leave).join(User, User.id == Leave.faculty_id).order_by(Leave.created_at.desc())
    q_stmt = select(QueryRow).join(User, User.id == QueryRow.student_id).order_by(QueryRow.updated_at.desc())
    if dept:
        lv_stmt = lv_stmt.where(User.department == dept)
        q_stmt = q_stmt.where(User.department == dept)
    for lv in db.scalars(lv_stmt.limit(6)):
        fac = db.get(User, lv.faculty_id)
        items.append({
            "id": f"leave-{lv.id}",
            "type": "LEAVE",
            "title": f"{fac.name if fac else 'Faculty'} — {lv.status.title()} leave",
            "detail": f"{lv.start_date} to {lv.end_date}: {lv.reason[:80]}",
            "timestamp": lv.created_at.isoformat(),
        })
    for q in db.scalars(q_stmt.limit(6)):
        stu = db.get(User, q.student_id)
        items.append({
            "id": f"query-{q.id}",
            "type": "QUERY",
            "title": f"{q.category} query ({q.status.replace('_', ' ').title()})",
            "detail": f"{stu.name if stu else 'Student'}: {q.description[:80]}",
            "timestamp": q.updated_at.isoformat(),
        })
    for ev in db.scalars(select(AcademicEvent).order_by(AcademicEvent.created_at.desc()).limit(4)):
        items.append({
            "id": f"event-{ev.id}",
            "type": "CALENDAR",
            "title": f"{ev.event_type.title()}: {ev.title}",
            "detail": f"{ev.start_date} to {ev.end_date}",
            "timestamp": ev.created_at.isoformat(),
        })
    items.sort(key=lambda x: x["timestamp"], reverse=True)
    return items[:max(1, min(limit, 30))]
