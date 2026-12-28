"""Run:  python -m app.seed   (safe to re-run)"""
from sqlalchemy import select
from .database import Base, engine, SessionLocal
from .models import User, Subject, TimetableSlot
from .security import hash_password

PASSWORD = "Password@123"


def get_or_create_user(db, name, email, role, dept="CSE"):
    u = db.scalar(select(User).where(User.email == email))
    if not u:
        u = User(name=name, email=email, role=role, department=dept,
                 password_hash=hash_password(PASSWORD))
        db.add(u)
        db.flush()
    return u


def get_or_create_subject(db, code, name):
    s = db.scalar(select(Subject).where(Subject.code == code))
    if not s:
        s = Subject(code=code, name=name, department="CSE")
        db.add(s)
        db.flush()
    return s


def main():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    get_or_create_user(db, "HOD Sharma", "hod@college.edu", "HOD")
    a = get_or_create_user(db, "Faculty A", "a@college.edu", "FACULTY")
    b = get_or_create_user(db, "Faculty B", "b@college.edu", "FACULTY")
    c = get_or_create_user(db, "Faculty C", "c@college.edu", "FACULTY")
    get_or_create_user(db, "Student One", "s1@college.edu", "STUDENT")
    get_or_create_user(db, "Student Two", "s2@college.edu", "STUDENT")

    se = get_or_create_subject(db, "CS301", "Software Engineering")
    dbms = get_or_create_subject(db, "CS302", "Databases")

    slots = [
        (a, se, 1, 1, "SE-A"), (a, se, 3, 2, "SE-A"),
        (b, dbms, 1, 2, "SE-A"), (c, dbms, 2, 1, "SE-B"),
    ]
    for fac, sub, day, period, cls in slots:
        exists = db.scalar(select(TimetableSlot).where(
            TimetableSlot.faculty_id == fac.id,
            TimetableSlot.day_of_week == day, TimetableSlot.period == period))
        if not exists:
            db.add(TimetableSlot(faculty_id=fac.id, subject_id=sub.id,
                                 day_of_week=day, period=period, class_name=cls))
    db.commit()
    db.close()
    print(f"Seeded. All passwords: {PASSWORD}")


if __name__ == "__main__":
    main()
