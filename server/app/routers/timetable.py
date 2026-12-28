from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import get_current_user, require_roles
from ..models import TimetableSlot, Subject, Substitution, User, FACULTY, HOD
from ..schemas import (SubjectIn, SubjectOut, TimetableIn, TimetablePatch, TimetableOut)
from ..services.substitution import cover_new_slot

router = APIRouter(prefix="/api", tags=["timetable"])

OPEN = ("UNASSIGNED", "PROPOSED", "CONFIRMED")   # substitution states that still matter


def slot_out(db: Session, s: TimetableSlot, created: int | None = None) -> TimetableOut:
    f, subj = db.get(User, s.faculty_id), db.get(Subject, s.subject_id)
    return TimetableOut(id=s.id, faculty_id=f.id, faculty_name=f.name, subject_id=subj.id,
                        subject_code=subj.code, subject_name=subj.name,
                        day_of_week=s.day_of_week, period=s.period, class_name=s.class_name,
                        room=s.room, substitutions_created=created)


def check_refs(db: Session, faculty_id: int, subject_id: int):
    f = db.get(User, faculty_id)
    if f is None or f.role != FACULTY:
        raise HTTPException(422, "Faculty member not found")
    if db.get(Subject, subject_id) is None:
        raise HTTPException(422, "Subject not found")
    return f


def check_conflicts(db: Session, faculty: User, day: int, period: int, exclude_id: int | None):
    clash = db.scalar(select(TimetableSlot).where(
        TimetableSlot.faculty_id == faculty.id, TimetableSlot.day_of_week == day,
        TimetableSlot.period == period, TimetableSlot.id != (exclude_id or 0)))
    if clash:
        raise HTTPException(409, f"{faculty.name} already has a lecture in period {period} on that day")
    duties = db.scalars(select(Substitution).where(
        Substitution.substitute_id == faculty.id, Substitution.period == period,
        Substitution.status.in_(("PROPOSED", "CONFIRMED")), Substitution.date >= date.today())).all()
    for d in duties:
        if d.date.isoweekday() == day:
            raise HTTPException(409, f"{faculty.name} is already substituting in period {period} on {d.date}")


# ---------- subjects ----------
@router.get("/subjects", response_model=list[SubjectOut])
def list_subjects(db: Session = Depends(get_db), _=Depends(get_current_user)):
    return db.scalars(select(Subject).order_by(Subject.code)).all()


@router.post("/subjects", response_model=SubjectOut, status_code=201)
def add_subject(body: SubjectIn, db: Session = Depends(get_db), _=Depends(require_roles(HOD))):
    code = body.code.strip().upper()
    if db.scalar(select(Subject.id).where(Subject.code == code)):
        raise HTTPException(409, f"Subject code {code} already exists")
    s = Subject(code=code, name=body.name.strip(), department=body.department)
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


# ---------- timetable ----------
@router.get("/timetable", response_model=list[TimetableOut])
def list_timetable(faculty_id: int | None = None, db: Session = Depends(get_db),
                   user: User = Depends(get_current_user)):
    if user.role not in (FACULTY, HOD):
        raise HTTPException(403, "Not allowed for your role")
    stmt = select(TimetableSlot).order_by(TimetableSlot.day_of_week, TimetableSlot.period)
    if user.role == FACULTY:
        stmt = stmt.where(TimetableSlot.faculty_id == user.id)   # faculty see only their own
    elif faculty_id is not None:
        stmt = stmt.where(TimetableSlot.faculty_id == faculty_id)
    return [slot_out(db, s) for s in db.scalars(stmt)]


@router.post("/timetable", response_model=TimetableOut, status_code=201)
def add_slot(body: TimetableIn, db: Session = Depends(get_db), _=Depends(require_roles(HOD))):
    f = check_refs(db, body.faculty_id, body.subject_id)
    check_conflicts(db, f, body.day_of_week, body.period, None)
    slot = TimetableSlot(faculty_id=f.id, subject_id=body.subject_id, day_of_week=body.day_of_week,
                         period=body.period, class_name=body.class_name.strip(),
                         room=(body.room or "").strip() or None)
    db.add(slot)
    db.flush()
    created = cover_new_slot(db, slot)
    db.commit()
    db.refresh(slot)
    return slot_out(db, slot, created or None)


@router.patch("/timetable/{slot_id}", response_model=TimetableOut)
def edit_slot(slot_id: int, body: TimetablePatch, db: Session = Depends(get_db),
              _=Depends(require_roles(HOD))):
    slot = db.get(TimetableSlot, slot_id)
    if slot is None:
        raise HTTPException(404, "Lecture slot not found")
    data = body.model_dump(exclude_unset=True)
    new = {k: data.get(k, getattr(slot, k)) for k in ("faculty_id", "subject_id", "day_of_week", "period")}
    f = check_refs(db, new["faculty_id"], new["subject_id"])

    moved = any(new[k] != getattr(slot, k) for k in ("faculty_id", "day_of_week", "period"))
    if moved:
        if db.scalar(select(Substitution.id).where(
                Substitution.slot_id == slot.id, Substitution.status.in_(OPEN),
                Substitution.date >= date.today())):
            raise HTTPException(409, "This lecture has upcoming substitutions. Resolve them before "
                                     "changing its faculty, day or period")
        check_conflicts(db, f, new["day_of_week"], new["period"], slot.id)

    for k, v in data.items():
        if k in ("class_name", "room") and isinstance(v, str):
            v = v.strip() or None if k == "room" else v.strip()
        setattr(slot, k, v)
    db.flush()
    created = cover_new_slot(db, slot) if moved else 0
    db.commit()
    db.refresh(slot)
    return slot_out(db, slot, created or None)


@router.delete("/timetable/{slot_id}", status_code=204)
def delete_slot(slot_id: int, db: Session = Depends(get_db), _=Depends(require_roles(HOD))):
    slot = db.get(TimetableSlot, slot_id)
    if slot is None:
        raise HTTPException(404, "Lecture slot not found")
    if db.scalar(select(Substitution.id).where(Substitution.slot_id == slot_id)):
        raise HTTPException(409, "This lecture has substitution records and cannot be deleted. "
                                 "Edit it instead")
    db.delete(slot)
    db.commit()
    return Response(status_code=204)
