from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import assert_same_department, get_current_user, require_roles, resolve_department
from ..models import ATTENDANCE_STATUSES, AttendanceRecord, FACULTY, HOD, SUPER_ADMIN, User
from ..schemas import AttendanceIn, AttendanceOut

router = APIRouter(prefix="/api/attendance", tags=["attendance"])


def _out(db: Session, r: AttendanceRecord) -> AttendanceOut:
    f = db.get(User, r.faculty_id)
    return AttendanceOut(
        id=r.id,
        faculty_id=r.faculty_id,
        faculty_name=f.name if f else "Unknown",
        department=f.department if f else None,
        date=r.date,
        status=r.status,
        note=r.note,
        is_demo=r.is_demo,
    )


@router.get("", response_model=list[AttendanceOut])
def list_attendance(
    faculty_id: int | None = None,
    department: str | None = None,
    status_: str | None = Query(None, alias="status"),
    date_from: date | None = None,
    date_to: date | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if user.role not in (FACULTY, HOD, SUPER_ADMIN):
        raise HTTPException(403, "Not allowed for your role")
    if date_from and date_to and date_from > date_to:
        raise HTTPException(422, "date_from cannot be after date_to")
    stmt = (
        select(AttendanceRecord)
        .join(User, User.id == AttendanceRecord.faculty_id)
        .order_by(AttendanceRecord.date.desc(), User.name)
    )
    if user.role == FACULTY:
        stmt = stmt.where(AttendanceRecord.faculty_id == user.id)
    else:
        dept = resolve_department(user, department)
        if dept:
            stmt = stmt.where(User.department == dept)
        if faculty_id is not None:
            target = db.get(User, faculty_id)
            if target is not None:
                assert_same_department(user, target.department, "faculty attendance")
            stmt = stmt.where(AttendanceRecord.faculty_id == faculty_id)
    if status_:
        if status_ not in ATTENDANCE_STATUSES:
            raise HTTPException(422, "Invalid attendance status")
        stmt = stmt.where(AttendanceRecord.status == status_)
    if date_from:
        stmt = stmt.where(AttendanceRecord.date >= date_from)
    if date_to:
        stmt = stmt.where(AttendanceRecord.date <= date_to)
    return [_out(db, r) for r in db.scalars(stmt.limit(400))]


@router.post("", response_model=AttendanceOut, status_code=201)
def mark_attendance(
    body: AttendanceIn,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(HOD, SUPER_ADMIN)),
):
    f = db.get(User, body.faculty_id)
    if f is None or f.role != FACULTY:
        raise HTTPException(422, "Faculty member not found")
    assert_same_department(actor, f.department, "faculty attendance")
    existing = db.scalar(
        select(AttendanceRecord).where(
            AttendanceRecord.faculty_id == body.faculty_id,
            AttendanceRecord.date == body.date,
        )
    )
    if existing:
        existing.status = body.status
        existing.note = (body.note or "").strip() or None
        existing.is_demo = False
        db.commit()
        db.refresh(existing)
        return _out(db, existing)
    rec = AttendanceRecord(
        faculty_id=body.faculty_id,
        date=body.date,
        status=body.status,
        note=(body.note or "").strip() or None,
        is_demo=False,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return _out(db, rec)
