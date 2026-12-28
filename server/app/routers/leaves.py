from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select, and_, or_
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import get_current_user, require_roles
from ..models import utcnow, Leave, User, FACULTY, HOD, LEAVE_STATUSES
from ..schemas import LeaveCreate, LeaveOut, LeaveDecision
from ..services.notifications import notify, notify_role
from ..services.substitution import generate_for_leave, release_substitute_duties

router = APIRouter(prefix="/api/leaves", tags=["leaves"])


def to_out(leave: Leave, affected: int | None = None) -> LeaveOut:
    return LeaveOut(
        id=leave.id, faculty_id=leave.faculty_id, faculty_name=leave.faculty.name,
        start_date=leave.start_date, end_date=leave.end_date, reason=leave.reason,
        status=leave.status, decision_note=leave.decision_note,
        decided_at=leave.decided_at, created_at=leave.created_at,
        affected_lectures=affected,
    )


@router.post("", response_model=LeaveOut, status_code=status.HTTP_201_CREATED)
def apply_leave(body: LeaveCreate, db: Session = Depends(get_db),
                user: User = Depends(require_roles(FACULTY))):
    overlap = db.scalar(select(Leave).where(
        Leave.faculty_id == user.id,
        Leave.status.in_(("PENDING", "APPROVED")),
        and_(Leave.start_date <= body.end_date, Leave.end_date >= body.start_date),
    ))
    if overlap:
        raise HTTPException(status.HTTP_409_CONFLICT,
                            "You already have a pending or approved leave in this period")

    leave = Leave(faculty_id=user.id, start_date=body.start_date,
                  end_date=body.end_date, reason=body.reason.strip(), status="PENDING")
    db.add(leave)
    db.flush()
    notify_role(db, HOD, "LEAVE_REQUEST",
                f"{user.name} applied for leave {body.start_date} to {body.end_date}",
                leave.id)
    db.commit()
    db.refresh(leave)
    return to_out(leave)


@router.get("", response_model=list[LeaveOut])
def list_leaves(status_: str | None = Query(None, alias="status"), q: str | None = None,
                date_from: date | None = None, date_to: date | None = None,
                db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if user.role not in (FACULTY, HOD):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not allowed for your role")
    if date_from and date_to and date_from > date_to:
        raise HTTPException(422, "date_from cannot be after date_to")
    stmt = select(Leave).join(User, User.id == Leave.faculty_id).order_by(Leave.created_at.desc(), Leave.id.desc())
    if user.role == FACULTY:
        stmt = stmt.where(Leave.faculty_id == user.id)  # faculty see only their own
    if status_:
        if status_ not in LEAVE_STATUSES:
            raise HTTPException(422, "Invalid status")
        stmt = stmt.where(Leave.status == status_)
    if q and q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(User.name.ilike(like), Leave.reason.ilike(like)))
    if date_from:                                   # leaves that overlap the range
        stmt = stmt.where(Leave.end_date >= date_from)
    if date_to:
        stmt = stmt.where(Leave.start_date <= date_to)
    return [to_out(l) for l in db.scalars(stmt)]


@router.post("/{leave_id}/cancel", response_model=LeaveOut)
def cancel_leave(leave_id: int, db: Session = Depends(get_db),
                 user: User = Depends(require_roles(FACULTY))):
    leave = db.get(Leave, leave_id)
    if leave is None or leave.faculty_id != user.id:      # not yours = not found
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Leave request not found")
    if leave.status != "PENDING":
        raise HTTPException(status.HTTP_409_CONFLICT,
                            f"Only a pending request can be cancelled (this one is {leave.status.lower()})")
    leave.status = "CANCELLED"
    notify_role(db, HOD, "LEAVE_CANCELLED",
                f"{user.name} cancelled their leave request {leave.start_date} to {leave.end_date}", leave.id)
    db.commit()
    db.refresh(leave)
    return to_out(leave)


@router.patch("/{leave_id}", response_model=LeaveOut)
def decide_leave(leave_id: int, body: LeaveDecision, db: Session = Depends(get_db),
                 hod: User = Depends(require_roles(HOD))):
    leave = db.get(Leave, leave_id)
    if leave is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Leave request not found")
    if leave.status != "PENDING":
        raise HTTPException(status.HTTP_409_CONFLICT,
                            f"This request was already {leave.status.lower()}")

    leave.status = "APPROVED" if body.action == "approve" else "REJECTED"
    leave.decided_by_id = hod.id
    leave.decided_at = utcnow()
    leave.decision_note = (body.note or "").strip() or None

    verb = "approved" if body.action == "approve" else "rejected"
    notify(db, leave.faculty_id, "LEAVE_DECISION",
           f"Your leave {leave.start_date} to {leave.end_date} was {verb}", leave.id)
    affected = None
    if leave.status == "APPROVED":
        db.flush()
        # 1) free this faculty from any substitution duties in the range
        release_substitute_duties(db, leave.faculty_id, leave.start_date, leave.end_date)
        # 2) find their own affected lectures and auto-propose substitutes
        affected = generate_for_leave(db, leave)
    db.commit()
    db.refresh(leave)
    return to_out(leave, affected)
