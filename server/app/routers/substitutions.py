from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select, or_
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import assert_same_department, get_current_user, require_roles, resolve_department
from ..models import (Substitution, SubstitutionBalance, TimetableSlot, Subject, User,
                      FACULTY, HOD, SUPER_ADMIN, SUB_STATUSES)
from ..schemas import SubstitutionOut, SubstitutionAction, CandidateOut, BalanceOut
from ..services import substitution as svc

router = APIRouter(prefix="/api", tags=["substitutions"])


def to_out(db: Session, s: Substitution) -> SubstitutionOut:
    slot = db.get(TimetableSlot, s.slot_id)
    subj = db.get(Subject, slot.subject_id)
    absent = db.get(User, s.absent_faculty_id)
    sub_user = db.get(User, s.substitute_id) if s.substitute_id else None
    return SubstitutionOut(
        id=s.id, leave_id=s.leave_id, date=s.date, period=s.period,
        class_name=slot.class_name, subject_name=subj.name,
        absent_faculty_id=absent.id, absent_faculty_name=absent.name,
        substitute_id=s.substitute_id, substitute_name=sub_user.name if sub_user else None,
        status=s.status, proposed_by_system=s.proposed_by_system, confirmed_at=s.confirmed_at)


def get_sub(db: Session, sub_id: int, actor: User | None = None) -> Substitution:
    s = db.get(Substitution, sub_id)
    if s is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Substitution not found")
    if actor is not None:
        absent = db.get(User, s.absent_faculty_id)
        assert_same_department(actor, absent.department if absent else None, "substitution")
    return s


@router.get("/substitutions", response_model=list[SubstitutionOut])
def list_substitutions(leave_id: int | None = None,
                       department: str | None = None,
                       status_: str | None = Query(None, alias="status"),
                       db: Session = Depends(get_db),
                       actor: User = Depends(require_roles(HOD, SUPER_ADMIN))):
    dept = resolve_department(actor, department)
    stmt = (
        select(Substitution)
        .join(User, User.id == Substitution.absent_faculty_id)
        .order_by(Substitution.date, Substitution.period)
    )
    if dept:
        stmt = stmt.where(User.department == dept)
    if leave_id is not None:
        stmt = stmt.where(Substitution.leave_id == leave_id)
    if status_:
        if status_ not in SUB_STATUSES:
            raise HTTPException(422, "Invalid status")
        stmt = stmt.where(Substitution.status == status_)
    return [to_out(db, s) for s in db.scalars(stmt)]


@router.get("/substitutions/my-duties", response_model=list[SubstitutionOut])
def my_duties(db: Session = Depends(get_db), user: User = Depends(require_roles(FACULTY))):
    stmt = select(Substitution).where(
        Substitution.substitute_id == user.id, Substitution.status == "CONFIRMED",
        Substitution.date >= date.today()).order_by(Substitution.date, Substitution.period)
    return [to_out(db, s) for s in db.scalars(stmt)]


@router.post("/substitutions/confirm-all")
def confirm_all(leave_id: int, db: Session = Depends(get_db),
                hod: User = Depends(require_roles(HOD, SUPER_ADMIN))):
    subs = db.scalars(select(Substitution).where(
        Substitution.leave_id == leave_id, Substitution.status == "PROPOSED")
        .order_by(Substitution.date, Substitution.period)).all()
    if subs:
        absent = db.get(User, subs[0].absent_faculty_id)
        assert_same_department(hod, absent.department if absent else None, "substitution")
    confirmed, skipped = 0, []
    for s in subs:
        if svc.ineligible_reason(db, s.substitute_id, s):
            skipped.append(s.id)
            continue
        svc.confirm_substitution(db, s, hod)
        db.flush()
        confirmed += 1
    db.commit()
    return {"confirmed": confirmed, "skipped": skipped}


@router.get("/substitutions/{sub_id}/candidates", response_model=list[CandidateOut])
def candidates(sub_id: int, db: Session = Depends(get_db),
               actor: User = Depends(require_roles(HOD, SUPER_ADMIN))):
    return svc.candidates_for(db, get_sub(db, sub_id, actor))


@router.patch("/substitutions/{sub_id}", response_model=SubstitutionOut)
def act(sub_id: int, body: SubstitutionAction, db: Session = Depends(get_db),
        hod: User = Depends(require_roles(HOD, SUPER_ADMIN))):
    sub = get_sub(db, sub_id, hod)

    if body.action == "confirm":
        if sub.status != "PROPOSED":
            raise HTTPException(409, f"Only proposed substitutions can be confirmed (this is {sub.status.lower()})")
        reason = svc.ineligible_reason(db, sub.substitute_id, sub)
        if reason:
            raise HTTPException(409, f"Cannot confirm: {reason}")
        svc.confirm_substitution(db, sub, hod)

    elif body.action == "change":
        if body.substitute_id is None:
            raise HTTPException(422, "substitute_id is required to change the substitute")
        if sub.status == "CONFIRMED" and sub.substitute_id == body.substitute_id:
            raise HTTPException(409, "This faculty member is already assigned")
        reason = svc.ineligible_reason(db, body.substitute_id, sub)
        if reason:
            raise HTTPException(409, f"Cannot assign: {reason}")
        if sub.status == "CONFIRMED":
            svc.release_confirmed(db, sub)
        sub.previous_substitute_id = sub.substitute_id
        sub.substitute_id, sub.proposed_by_system = body.substitute_id, False
        svc.confirm_substitution(db, sub, hod)

    else:  # reject
        if sub.status not in ("PROPOSED", "CONFIRMED"):
            raise HTTPException(409, f"Nothing to reject (this is {sub.status.lower()})")
        if sub.status == "CONFIRMED":
            svc.release_confirmed(db, sub)
        sub.previous_substitute_id = sub.substitute_id
        sub.substitute_id, sub.status = None, "UNASSIGNED"

    db.commit()
    db.refresh(sub)
    return to_out(db, sub)


@router.get("/balances", response_model=list[BalanceOut])
def balances(department: str | None = None, db: Session = Depends(get_db),
             user: User = Depends(get_current_user)):
    if user.role not in (FACULTY, HOD, SUPER_ADMIN):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not allowed for your role")
    stmt = select(SubstitutionBalance).where(SubstitutionBalance.count > 0)
    if user.role == FACULTY:
        stmt = stmt.where(or_(SubstitutionBalance.owed_by_id == user.id,
                              SubstitutionBalance.owed_to_id == user.id))
        dept = None
    else:
        dept = resolve_department(user, department)
    out = []
    for b in db.scalars(stmt):
        debtor, creditor = db.get(User, b.owed_by_id), db.get(User, b.owed_to_id)
        if dept and debtor.department != dept and creditor.department != dept:
            continue
        out.append(BalanceOut(owed_by_id=b.owed_by_id, owed_by_name=debtor.name,
                              owed_to_id=b.owed_to_id, owed_to_name=creditor.name,
                              count=b.count))
    return out
