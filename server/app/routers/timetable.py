from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import assert_same_department, get_current_user, require_roles, resolve_department
from ..models import TimetableSlot, Subject, Substitution, User, FACULTY, HOD, SUPER_ADMIN
from ..schemas import (SubjectIn, SubjectOut, TimetableIn, TimetablePatch, TimetableOut)
from ..services.substitution import cover_new_slot

router = APIRouter(prefix="/api", tags=["timetable"])

OPEN = ("UNASSIGNED", "PROPOSED", "CONFIRMED")   # substitution states that still matter


def slot_out(db: Session, s: TimetableSlot, created: int | None = None) -> TimetableOut:
    f, subj = db.get(User, s.faculty_id), db.get(Subject, s.subject_id)
    return TimetableOut(id=s.id, faculty_id=f.id, faculty_name=f.name, subject_id=subj.id,
                        subject_code=subj.code, subject_name=subj.name,
                        department=subj.department or f.department,
                        day_of_week=s.day_of_week, period=s.period, class_name=s.class_name,
                        room=s.room, substitutions_created=created)


def check_refs(db: Session, faculty_id: int, subject_id: int, actor: User):
    f = db.get(User, faculty_id)
    if f is None or f.role != FACULTY:
        raise HTTPException(422, "Faculty member not found")
    subj = db.get(Subject, subject_id)
    if subj is None:
        raise HTTPException(422, "Subject not found")
    assert_same_department(actor, f.department, "faculty member")
    if subj.department:
        assert_same_department(actor, subj.department, "subject")
    return f


def check_conflicts(db: Session, faculty: User, day: int, period: int,
                    exclude_id: int | None, room: str | None = None):
    clash = db.scalar(select(TimetableSlot).where(
        TimetableSlot.faculty_id == faculty.id, TimetableSlot.day_of_week == day,
        TimetableSlot.period == period, TimetableSlot.id != (exclude_id or 0)))
    if clash:
        raise HTTPException(409, f"{faculty.name} already has a lecture in period {period} on that day")
    clean_room = (room or "").strip()
    if clean_room:
        room_clash = db.scalar(select(TimetableSlot).where(
            func.lower(TimetableSlot.room) == clean_room.lower(),
            TimetableSlot.day_of_week == day,
            TimetableSlot.period == period,
            TimetableSlot.id != (exclude_id or 0),
        ))
        if room_clash:
            occ_faculty = db.get(User, room_clash.faculty_id)
            raise HTTPException(
                409,
                f"Room {clean_room} is already booked in period {period} on that day "
                f"({room_clash.class_name} by {occ_faculty.name if occ_faculty else 'another faculty'})",
            )
    duties = db.scalars(select(Substitution).where(
        Substitution.substitute_id == faculty.id, Substitution.period == period,
        Substitution.status.in_(("PROPOSED", "CONFIRMED")), Substitution.date >= date.today())).all()
    for d in duties:
        if d.date.isoweekday() == day:
            raise HTTPException(409, f"{faculty.name} is already substituting in period {period} on {d.date}")


# ---------- subjects ----------
@router.get("/subjects", response_model=list[SubjectOut])
def list_subjects(department: str | None = None, db: Session = Depends(get_db),
                  user: User = Depends(get_current_user)):
    stmt = select(Subject).order_by(Subject.code)
    dept = resolve_department(user, department)
    if dept:
        stmt = stmt.where((Subject.department == dept) | (Subject.department.is_(None)))
    return db.scalars(stmt).all()


@router.post("/subjects", response_model=SubjectOut, status_code=201)
def add_subject(body: SubjectIn, db: Session = Depends(get_db),
                actor: User = Depends(require_roles(HOD, SUPER_ADMIN))):
    code = body.code.strip().upper()
    if db.scalar(select(Subject.id).where(Subject.code == code)):
        raise HTTPException(409, f"Subject code {code} already exists")
    dept = resolve_department(actor, body.department) if actor.role != SUPER_ADMIN else (body.department or "").strip() or None
    s = Subject(code=code, name=body.name.strip(), department=dept)
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


# ---------- timetable ----------
@router.get("/timetable/conflicts")
def list_conflicts(department: str | None = None, db: Session = Depends(get_db),
                   actor: User = Depends(require_roles(HOD, SUPER_ADMIN))):
    """Detect faculty or classroom double-bookings scoped to the caller's department."""
    dept = resolve_department(actor, department)
    stmt = (
        select(TimetableSlot)
        .join(User, User.id == TimetableSlot.faculty_id)
        .order_by(TimetableSlot.day_of_week, TimetableSlot.period)
    )
    if dept:
        stmt = stmt.where(User.department == dept)
    slots = db.scalars(stmt).all()
    conflicts = []
    by_faculty: dict[tuple[int, int, int], list[TimetableSlot]] = {}
    by_room: dict[tuple[str, int, int], list[TimetableSlot]] = {}
    for s in slots:
        by_faculty.setdefault((s.faculty_id, s.day_of_week, s.period), []).append(s)
        if s.room and s.room.strip():
            by_room.setdefault((s.room.strip().lower(), s.day_of_week, s.period), []).append(s)

    for (fid, day, period), items in by_faculty.items():
        if len(items) > 1:
            fac = db.get(User, fid)
            conflicts.append({
                "type": "FACULTY",
                "day_of_week": day,
                "period": period,
                "resource": fac.name if fac else f"Faculty #{fid}",
                "slot_ids": [i.id for i in items],
                "detail": f"{len(items)} overlapping lectures assigned to {fac.name if fac else 'faculty'}",
            })

    for (_, day, period), items in by_room.items():
        if len(items) > 1:
            conflicts.append({
                "type": "ROOM",
                "day_of_week": day,
                "period": period,
                "resource": items[0].room,
                "slot_ids": [i.id for i in items],
                "detail": f"Room {items[0].room} double-booked for {', '.join(i.class_name for i in items)}",
            })
    return conflicts


@router.get("/timetable", response_model=list[TimetableOut])
def list_timetable(faculty_id: int | None = None, department: str | None = None,
                   day_of_week: int | None = None, db: Session = Depends(get_db),
                   user: User = Depends(get_current_user)):
    if user.role not in (FACULTY, HOD, SUPER_ADMIN):
        raise HTTPException(403, "Not allowed for your role")
    stmt = (
        select(TimetableSlot)
        .join(Subject, Subject.id == TimetableSlot.subject_id)
        .join(User, User.id == TimetableSlot.faculty_id)
        .order_by(TimetableSlot.day_of_week, TimetableSlot.period)
    )
    if user.role == FACULTY:
        stmt = stmt.where(TimetableSlot.faculty_id == user.id)   # faculty see only their own
    else:
        dept = resolve_department(user, department)
        if dept:
            stmt = stmt.where(User.department == dept)
        if faculty_id is not None:
            target = db.get(User, faculty_id)
            if target is not None:
                assert_same_department(user, target.department, "faculty timetable")
            stmt = stmt.where(TimetableSlot.faculty_id == faculty_id)
    if day_of_week is not None:
        stmt = stmt.where(TimetableSlot.day_of_week == day_of_week)
    return [slot_out(db, s) for s in db.scalars(stmt)]


@router.post("/timetable", response_model=TimetableOut, status_code=201)
def add_slot(body: TimetableIn, db: Session = Depends(get_db),
             actor: User = Depends(require_roles(HOD, SUPER_ADMIN))):
    f = check_refs(db, body.faculty_id, body.subject_id, actor)
    check_conflicts(db, f, body.day_of_week, body.period, None, body.room)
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
              actor: User = Depends(require_roles(HOD, SUPER_ADMIN))):
    slot = db.get(TimetableSlot, slot_id)
    if slot is None:
        raise HTTPException(404, "Lecture slot not found")
    current_fac = db.get(User, slot.faculty_id)
    assert_same_department(actor, current_fac.department if current_fac else None, "lecture slot")

    data = body.model_dump(exclude_unset=True)
    new = {k: data.get(k, getattr(slot, k)) for k in ("faculty_id", "subject_id", "day_of_week", "period", "room")}
    f = check_refs(db, new["faculty_id"], new["subject_id"], actor)

    moved = any(new[k] != getattr(slot, k) for k in ("faculty_id", "day_of_week", "period"))
    room_changed = "room" in data and (new["room"] or "").strip().lower() != (slot.room or "").strip().lower()
    if moved:
        if db.scalar(select(Substitution.id).where(
                Substitution.slot_id == slot.id, Substitution.status.in_(OPEN),
                Substitution.date >= date.today())):
            raise HTTPException(409, "This lecture has upcoming substitutions. Resolve them before "
                                     "changing its faculty, day or period")
        check_conflicts(db, f, new["day_of_week"], new["period"], slot.id, new["room"])
    elif room_changed:
        check_conflicts(db, f, new["day_of_week"], new["period"], slot.id, new["room"])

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
def delete_slot(slot_id: int, db: Session = Depends(get_db),
                actor: User = Depends(require_roles(HOD, SUPER_ADMIN))):
    slot = db.get(TimetableSlot, slot_id)
    if slot is None:
        raise HTTPException(404, "Lecture slot not found")
    fac = db.get(User, slot.faculty_id)
    assert_same_department(actor, fac.department if fac else None, "lecture slot")
    if db.scalar(select(Substitution.id).where(Substitution.slot_id == slot_id)):
        raise HTTPException(409, "This lecture has substitution records and cannot be deleted. "
                                 "Edit it instead")
    db.delete(slot)
    db.commit()
    return Response(status_code=204)
