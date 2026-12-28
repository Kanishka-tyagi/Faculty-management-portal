"""Substitution logic: find affected lectures, auto-propose, rank, confirm, ledger."""
from datetime import date, timedelta
from sqlalchemy import select, func
from sqlalchemy.orm import Session
from ..models import (utcnow, Leave, Substitution, SubstitutionBalance, TimetableSlot, User,
                      Subject, FACULTY, HOD)
from .notifications import notify, notify_role

ACTIVE = ("PROPOSED", "CONFIRMED")   # statuses that reserve a faculty member's slot
MAX_PER_DAY = 3                      # TBD-3: daily substitution cap per faculty


# ---------- ledger (one lecture = 1) ----------
def adjust_balance(db: Session, debtor_id: int, creditor_id: int, delta: int):
    """debtor owes creditor `delta` more lectures (delta may be negative). Nets both directions."""
    def row(a, b):
        return db.scalar(select(SubstitutionBalance).where(
            SubstitutionBalance.owed_by_id == a, SubstitutionBalance.owed_to_id == b))
    fwd, rev = row(debtor_id, creditor_id), row(creditor_id, debtor_id)
    net = (fwd.count if fwd else 0) - (rev.count if rev else 0) + delta
    if fwd is None:
        fwd = SubstitutionBalance(owed_by_id=debtor_id, owed_to_id=creditor_id, count=0)
        db.add(fwd)
    if rev is None:
        rev = SubstitutionBalance(owed_by_id=creditor_id, owed_to_id=debtor_id, count=0)
        db.add(rev)
    fwd.count, rev.count = max(net, 0), max(-net, 0)


# ---------- eligibility ----------
def ineligible_reason(db: Session, faculty_id: int | None, sub: Substitution) -> str | None:
    """None if the faculty member can take this lecture, else a human-readable reason."""
    if faculty_id is None:
        return "No substitute selected"
    f = db.get(User, faculty_id)
    if f is None or f.role != FACULTY:
        return "Substitute must be a faculty member"
    if f.id == sub.absent_faculty_id:
        return "The absent faculty cannot substitute for themselves"
    absent = db.get(User, sub.absent_faculty_id)
    if absent and absent.department and f.department and f.department.lower() != absent.department.lower():
        return f"{f.name} belongs to another department ({f.department})"
    day = sub.date.isoweekday()
    if db.scalar(select(TimetableSlot.id).where(
            TimetableSlot.faculty_id == f.id, TimetableSlot.day_of_week == day,
            TimetableSlot.period == sub.period)):
        return f"{f.name} has their own lecture in period {sub.period}"
    if db.scalar(select(Substitution.id).where(
            Substitution.substitute_id == f.id, Substitution.date == sub.date,
            Substitution.period == sub.period, Substitution.status.in_(ACTIVE),
            Substitution.id != sub.id)):
        return f"{f.name} already covers another lecture in period {sub.period}"
    if db.scalar(select(Leave.id).where(
            Leave.faculty_id == f.id, Leave.status == "APPROVED",
            Leave.start_date <= sub.date, Leave.end_date >= sub.date)):
        return f"{f.name} is on approved leave on {sub.date}"
    day_load = db.scalar(select(func.count()).select_from(Substitution).where(
        Substitution.substitute_id == f.id, Substitution.date == sub.date,
        Substitution.status.in_(ACTIVE), Substitution.id != sub.id)) or 0
    if day_load >= MAX_PER_DAY:
        return f"{f.name} already has {MAX_PER_DAY} substitutions on {sub.date}"
    return None


def candidates_for(db: Session, sub: Substitution) -> list[dict]:
    """Eligible faculty, best first: owes the absent faculty > same subject >
    same department > lightest week > lowest id."""
    absent = db.get(User, sub.absent_faculty_id)
    slot = db.get(TimetableSlot, sub.slot_id)
    same_subject_ids = set(db.scalars(select(TimetableSlot.faculty_id).where(
        TimetableSlot.subject_id == slot.subject_id)))
    wk_start = sub.date - timedelta(days=sub.date.weekday())
    wk_end = wk_start + timedelta(days=6)

    out = []
    q_fac = select(User).where(User.role == FACULTY, User.id != absent.id)
    if absent.department:
        q_fac = q_fac.where(User.department == absent.department)
    for f in db.scalars(q_fac):
        if ineligible_reason(db, f.id, sub):
            continue
        owes = db.scalar(select(SubstitutionBalance.count).where(
            SubstitutionBalance.owed_by_id == f.id,
            SubstitutionBalance.owed_to_id == absent.id)) or 0
        week_load = db.scalar(select(func.count()).select_from(Substitution).where(
            Substitution.substitute_id == f.id, Substitution.status.in_(ACTIVE),
            Substitution.date >= wk_start, Substitution.date <= wk_end,
            Substitution.id != sub.id)) or 0
        out.append({"id": f.id, "name": f.name, "department": f.department,
                    "owes_absent": owes, "same_subject": f.id in same_subject_ids,
                    "same_department": f.department == absent.department,
                    "week_load": week_load})
    out.sort(key=lambda c: (-c["owes_absent"], not c["same_subject"],
                            not c["same_department"], c["week_load"], c["id"]))
    return out


def auto_propose(db: Session, sub: Substitution):
    cands = candidates_for(db, sub)
    if cands:
        sub.substitute_id, sub.status, sub.proposed_by_system = cands[0]["id"], "PROPOSED", True
    else:
        sub.substitute_id, sub.status = None, "UNASSIGNED"
    db.flush()


# ---------- describing a lecture ----------
def describe(db: Session, sub: Substitution) -> str:
    slot = db.get(TimetableSlot, sub.slot_id)
    subject = db.get(Subject, slot.subject_id)
    return f"{subject.name} ({slot.class_name}), period {sub.period} on {sub.date}"


# ---------- on leave approval ----------
def generate_for_leave(db: Session, leave: Leave) -> int:
    """Create a substitution row (and an auto proposal) for each affected lecture."""
    slots = db.scalars(select(TimetableSlot).where(TimetableSlot.faculty_id == leave.faculty_id)).all()
    by_day: dict[int, list[TimetableSlot]] = {}
    for s in slots:
        by_day.setdefault(s.day_of_week, []).append(s)

    count, d = 0, leave.start_date
    while d <= leave.end_date:
        for slot in sorted(by_day.get(d.isoweekday(), []), key=lambda s: s.period):
            if db.scalar(select(Substitution.id).where(
                    Substitution.slot_id == slot.id, Substitution.date == d)):
                continue
            sub = Substitution(leave_id=leave.id, slot_id=slot.id, date=d, period=slot.period,
                               absent_faculty_id=leave.faculty_id, status="UNASSIGNED")
            db.add(sub)
            db.flush()
            auto_propose(db, sub)
            count += 1
        d += timedelta(days=1)
    return count


def release_substitute_duties(db: Session, faculty_id: int, start: date, end: date):
    """Faculty just went on approved leave: take them off any duties in that range and
    re-propose someone else. The HOD must confirm the new proposal."""
    subs = db.scalars(select(Substitution).where(
        Substitution.substitute_id == faculty_id, Substitution.date >= start,
        Substitution.date <= end, Substitution.status.in_(ACTIVE))).all()
    for sub in subs:
        info = describe(db, sub)
        if sub.status == "CONFIRMED":
            adjust_balance(db, sub.absent_faculty_id, faculty_id, -1)
            notify(db, faculty_id, "SUBSTITUTION_CANCELLED",
                   f"Your substitution duty ({info}) was cancelled because you are on leave", sub.id)
        sub.previous_substitute_id = faculty_id
        sub.substitute_id, sub.status = None, "UNASSIGNED"
        db.flush()
        auto_propose(db, sub)
        notify_role(db, HOD, "SUBSTITUTION_REVIEW",
                    f"{info} needs a new substitute proposal review", sub.id)


# ---------- HOD actions ----------
def confirm_substitution(db: Session, sub: Substitution, hod: User):
    sub.status, sub.confirmed_by_id, sub.confirmed_at = "CONFIRMED", hod.id, utcnow()
    adjust_balance(db, sub.absent_faculty_id, sub.substitute_id, +1)
    info = describe(db, sub)
    absent = db.get(User, sub.absent_faculty_id)
    notify(db, sub.substitute_id, "SUBSTITUTION_ASSIGNED",
           f"You are assigned to cover {info} for {absent.name}", sub.id)
    substitute = db.get(User, sub.substitute_id)
    notify(db, sub.absent_faculty_id, "SUBSTITUTION_ASSIGNED",
           f"{substitute.name} will cover your lecture: {info}", sub.id)


def release_confirmed(db: Session, sub: Substitution):
    """Undo a confirmed assignment: reverse the ledger and tell the old substitute."""
    adjust_balance(db, sub.absent_faculty_id, sub.substitute_id, -1)
    notify(db, sub.substitute_id, "SUBSTITUTION_CANCELLED",
           f"Your substitution duty ({describe(db, sub)}) was cancelled", sub.id)


def cover_new_slot(db: Session, slot: TimetableSlot) -> int:
    """A lecture was added/moved: if its faculty is on approved (current or future) leave
    on matching dates, create substitution rows and proposals for them."""
    leaves = db.scalars(select(Leave).where(
        Leave.faculty_id == slot.faculty_id, Leave.status == "APPROVED",
        Leave.end_date >= date.today())).all()
    created = 0
    for lv in leaves:
        d = max(lv.start_date, date.today())
        while d <= lv.end_date:
            if d.isoweekday() == slot.day_of_week and not db.scalar(select(Substitution.id).where(
                    Substitution.slot_id == slot.id, Substitution.date == d)):
                sub = Substitution(leave_id=lv.id, slot_id=slot.id, date=d, period=slot.period,
                                   absent_faculty_id=slot.faculty_id, status="UNASSIGNED")
                db.add(sub)
                db.flush()
                auto_propose(db, sub)
                created += 1
            d += timedelta(days=1)
    if created:
        f = db.get(User, slot.faculty_id)
        notify_role(db, HOD, "SUBSTITUTION_REVIEW",
                    f"A lecture added for {f.name} falls in an approved leave: "
                    f"{created} lecture(s) need cover review", slot.id)
    return created
