"""Safe, idempotent demo data seeder for the Faculty Management Portal.

Run from repository root:
    .\\venv\\Scripts\\python -m app.seed_demo   (with PYTHONPATH=server)
Or from server/:
    python -m app.seed_demo

Guarantees:
- Never deletes or overwrites existing records.
- Safe to run multiple times without creating duplicates.
- Marks generated profile, attendance, and calendar rows with is_demo=True.
- Creates a conflict-free weekly timetable (no faculty or classroom double-booking).
"""
from datetime import date, timedelta
from sqlalchemy import func, select
from .database import Base, engine, SessionLocal
from .models import (
    AcademicEvent,
    AttendanceRecord,
    FacultyProfile,
    Leave,
    Notification,
    Query,
    Subject,
    TimetableSlot,
    User,
)
from .security import hash_password

DEMO_PASSWORD = "Password@123"

DEMO_FACULTY = [
    {
        "name": "Dr. Rajesh Kulkarni",
        "email": "rajesh.kulkarni@college.edu",
        "department": "CSE",
        "designation": "Professor",
        "qualification": "Ph.D. Computer Science, IIT Bombay",
        "specialization": "Distributed Systems & Cloud",
        "office_room": "CSE-204",
        "phone": "+91 98201 44102",
    },
    {
        "name": "Dr. Ananya Deshmukh",
        "email": "ananya.deshmukh@college.edu",
        "department": "CSE",
        "designation": "Associate Professor",
        "qualification": "Ph.D. Artificial Intelligence",
        "specialization": "Machine Learning & NLP",
        "office_room": "CSE-209",
        "phone": "+91 98201 44118",
    },
    {
        "name": "Prof. Vikramaditya Nair",
        "email": "vikram.nair@college.edu",
        "department": "CSE",
        "designation": "Assistant Professor",
        "qualification": "M.Tech Computer Engineering",
        "specialization": "Database Systems & Security",
        "office_room": "CSE-212",
        "phone": "+91 98201 44134",
    },
    {
        "name": "Dr. Meenakshi Iyer",
        "email": "meenakshi.iyer@college.edu",
        "department": "ECE",
        "designation": "Professor",
        "qualification": "Ph.D. Signal Processing, IISc",
        "specialization": "DSP & Embedded Systems",
        "office_room": "ECE-105",
        "phone": "+91 98204 51002",
    },
    {
        "name": "Prof. Karthik Subramanian",
        "email": "karthik.s@college.edu",
        "department": "ECE",
        "designation": "Associate Professor",
        "qualification": "M.Tech VLSI Design",
        "specialization": "VLSI & Microprocessors",
        "office_room": "ECE-108",
        "phone": "+91 98204 51019",
    },
    {
        "name": "Prof. Sneha Joshi",
        "email": "sneha.joshi@college.edu",
        "department": "ECE",
        "designation": "Assistant Professor",
        "qualification": "M.Tech Communication Engg.",
        "specialization": "Wireless Networks & IoT",
        "office_room": "ECE-114",
        "phone": "+91 98204 51027",
    },
    {
        "name": "Dr. Arvind Patel",
        "email": "arvind.patel@college.edu",
        "department": "ME",
        "designation": "Professor",
        "qualification": "Ph.D. Thermal Engineering",
        "specialization": "Thermodynamics & Heat Transfer",
        "office_room": "ME-301",
        "phone": "+91 98209 62004",
    },
    {
        "name": "Prof. Neha Verma",
        "email": "neha.verma@college.edu",
        "department": "ME",
        "designation": "Assistant Professor",
        "qualification": "M.Tech CAD/CAM",
        "specialization": "Robotics & Manufacturing",
        "office_room": "ME-306",
        "phone": "+91 98209 62018",
    },
]

DEMO_STUDENTS = [
    ("Aarav Mehta", "aarav.mehta@college.edu", "CSE"),
    ("Ishita Bansal", "ishita.bansal@college.edu", "ECE"),
    ("Rohan Tiwari", "rohan.tiwari@college.edu", "ME"),
]

DEMO_SUBJECTS = [
    ("CS401", "Machine Learning", "CSE"),
    ("CS402", "Distributed Systems", "CSE"),
    ("CS403", "Cyber Security", "CSE"),
    ("EC301", "Digital Signal Processing", "ECE"),
    ("EC302", "VLSI Design", "ECE"),
    ("EC303", "IoT & Wireless Networks", "ECE"),
    ("ME301", "Thermodynamics", "ME"),
    ("ME302", "CAD & Robotics", "ME"),
    ("ME303", "Manufacturing Processes", "ME"),
]

# Carefully arranged weekly timetable (email, subject_code, day, period, class_name, room)
DEMO_SLOTS = [
    # CSE
    ("rajesh.kulkarni@college.edu", "CS402", 1, 3, "TE-CSE-A", "C-301"),
    ("rajesh.kulkarni@college.edu", "CS402", 2, 2, "TE-CSE-B", "C-301"),
    ("rajesh.kulkarni@college.edu", "CS402", 4, 1, "TE-CSE-A", "C-301"),
    ("ananya.deshmukh@college.edu", "CS401", 1, 4, "BE-CSE-A", "C-302"),
    ("ananya.deshmukh@college.edu", "CS401", 3, 1, "BE-CSE-B", "C-302"),
    ("ananya.deshmukh@college.edu", "CS401", 5, 2, "BE-CSE-A", "C-302"),
    ("vikram.nair@college.edu", "CS403", 2, 4, "BE-CSE-A", "C-Lab-1"),
    ("vikram.nair@college.edu", "CS403", 4, 3, "BE-CSE-B", "C-Lab-1"),
    ("vikram.nair@college.edu", "CS403", 5, 1, "BE-CSE-A", "C-303"),
    # ECE
    ("meenakshi.iyer@college.edu", "EC301", 1, 1, "TE-ECE-A", "E-201"),
    ("meenakshi.iyer@college.edu", "EC301", 2, 3, "TE-ECE-B", "E-201"),
    ("meenakshi.iyer@college.edu", "EC301", 4, 2, "TE-ECE-A", "E-201"),
    ("karthik.s@college.edu", "EC302", 1, 2, "BE-ECE-A", "E-202"),
    ("karthik.s@college.edu", "EC302", 3, 3, "BE-ECE-A", "E-Lab-2"),
    ("karthik.s@college.edu", "EC302", 5, 3, "BE-ECE-B", "E-202"),
    ("sneha.joshi@college.edu", "EC303", 2, 1, "TE-ECE-A", "E-203"),
    ("sneha.joshi@college.edu", "EC303", 3, 4, "TE-ECE-B", "E-203"),
    ("sneha.joshi@college.edu", "EC303", 6, 1, "TE-ECE-A", "E-203"),
    # ME
    ("arvind.patel@college.edu", "ME301", 1, 3, "SE-ME-A", "M-101"),
    ("arvind.patel@college.edu", "ME301", 3, 2, "SE-ME-A", "M-101"),
    ("arvind.patel@college.edu", "ME301", 4, 4, "SE-ME-B", "M-101"),
    ("neha.verma@college.edu", "ME302", 2, 2, "TE-ME-A", "M-Lab-1"),
    ("neha.verma@college.edu", "ME303", 3, 4, "SE-ME-B", "M-102"),
    ("neha.verma@college.edu", "ME302", 5, 4, "TE-ME-A", "M-Lab-1"),
]


def _get_or_create_user(db, name, email, role, department):
    u = db.scalar(select(User).where(User.email == email))
    if not u:
        u = User(
            name=name,
            email=email,
            role=role,
            department=department,
            password_hash=hash_password(DEMO_PASSWORD),
        )
        db.add(u)
        db.flush()
    return u


def _last_weekdays(n: int) -> list[date]:
    days = []
    cur = date.today()
    while len(days) < n:
        if cur.weekday() < 6:  # Mon-Sat
            days.append(cur)
        cur -= timedelta(days=1)
    return list(reversed(days))


def main():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    counts = {
        "faculty_added": 0,
        "profiles_added": 0,
        "students_added": 0,
        "subjects_added": 0,
        "slots_added": 0,
        "slots_skipped_conflict": 0,
        "attendance_added": 0,
        "leaves_added": 0,
        "events_added": 0,
        "notifications_added": 0,
        "queries_added": 0,
    }

    try:
        # 0. Super Admin & department-specific HODs (idempotent)
        if not db.scalar(select(User).where(User.email == "admin@college.edu")):
            db.add(User(
                name="University Super Admin",
                email="admin@college.edu",
                role="SUPER_ADMIN",
                department=None,
                password_hash=hash_password(DEMO_PASSWORD),
            ))
            db.flush()
        _get_or_create_user(db, "Dr. Sundaram Rao", "ece.hod@college.edu", "HOD", "ECE")
        _get_or_create_user(db, "Dr. Kavita Kulkarni", "me.hod@college.edu", "HOD", "ME")

        # 1. Faculty members & extended profiles
        faculty_by_email: dict[str, User] = {}
        for f in DEMO_FACULTY:
            existing = db.scalar(select(User).where(User.email == f["email"]))
            if not existing:
                counts["faculty_added"] += 1
            u = _get_or_create_user(db, f["name"], f["email"], "FACULTY", f["department"])
            faculty_by_email[f["email"]] = u

            prof = db.scalar(select(FacultyProfile).where(FacultyProfile.user_id == u.id))
            if not prof:
                db.add(
                    FacultyProfile(
                        user_id=u.id,
                        designation=f["designation"],
                        qualification=f["qualification"],
                        specialization=f["specialization"],
                        office_room=f["office_room"],
                        phone=f["phone"],
                        is_demo=True,
                    )
                )
                counts["profiles_added"] += 1

        # 2. Students
        students_by_email: dict[str, User] = {}
        for name, email, dept in DEMO_STUDENTS:
            if not db.scalar(select(User).where(User.email == email)):
                counts["students_added"] += 1
            students_by_email[email] = _get_or_create_user(db, name, email, "STUDENT", dept)

        # 3. Subjects
        subjects_by_code: dict[str, Subject] = {}
        for code, name, dept in DEMO_SUBJECTS:
            s = db.scalar(select(Subject).where(Subject.code == code))
            if not s:
                s = Subject(code=code, name=name, department=dept)
                db.add(s)
                db.flush()
                counts["subjects_added"] += 1
            subjects_by_code[code] = s

        # 4. Conflict-free Weekly Timetable
        for email, code, day, period, cls_name, room in DEMO_SLOTS:
            fac = faculty_by_email[email]
            subj = subjects_by_code[code]
            fac_exists = db.scalar(
                select(TimetableSlot).where(
                    TimetableSlot.faculty_id == fac.id,
                    TimetableSlot.day_of_week == day,
                    TimetableSlot.period == period,
                )
            )
            if fac_exists:
                continue
            room_clash = db.scalar(
                select(TimetableSlot).where(
                    func.lower(TimetableSlot.room) == room.lower(),
                    TimetableSlot.day_of_week == day,
                    TimetableSlot.period == period,
                )
            )
            if room_clash:
                counts["slots_skipped_conflict"] += 1
                continue
            db.add(
                TimetableSlot(
                    faculty_id=fac.id,
                    subject_id=subj.id,
                    day_of_week=day,
                    period=period,
                    class_name=cls_name,
                    room=room,
                )
            )
            counts["slots_added"] += 1

        # 5. Demo Leaves (relative to today, idempotent by faculty + reason prefix)
        today = date.today()
        hod = db.scalar(select(User).where(User.role == "HOD").order_by(User.id))
        demo_leaves = [
            (
                "rajesh.kulkarni@college.edu",
                today + timedelta(days=3),
                today + timedelta(days=4),
                "[Demo] Attending IEEE Cloud Computing Conference keynote",
                "PENDING",
            ),
            (
                "meenakshi.iyer@college.edu",
                today,
                today + timedelta(days=1),
                "[Demo] Medical check-up and recovery",
                "APPROVED",
            ),
            (
                "arvind.patel@college.edu",
                today + timedelta(days=8),
                today + timedelta(days=9),
                "[Demo] Family function out of town",
                "PENDING",
            ),
            (
                "sneha.joshi@college.edu",
                today - timedelta(days=6),
                today - timedelta(days=5),
                "[Demo] Personal work and travel",
                "REJECTED",
            ),
            (
                "ananya.deshmukh@college.edu",
                today - timedelta(days=12),
                today - timedelta(days=11),
                "[Demo] Ph.D. external viva examiner duty",
                "APPROVED",
            ),
        ]
        for email, start, end, reason, status in demo_leaves:
            fac = faculty_by_email[email]
            exists = db.scalar(
                select(Leave).where(Leave.faculty_id == fac.id, Leave.reason == reason)
            )
            if not exists:
                lv = Leave(
                    faculty_id=fac.id,
                    start_date=start,
                    end_date=end,
                    reason=reason,
                    status=status,
                    decided_by_id=hod.id if status != "PENDING" and hod else None,
                    decision_note="[Demo] Processed via departmental review" if status != "PENDING" else None,
                )
                db.add(lv)
                db.flush()
                counts["leaves_added"] += 1
                if status == "PENDING" and hod:
                    db.add(
                        Notification(
                            user_id=hod.id,
                            type="LEAVE_REQUEST",
                            message=f"[Demo] {fac.name} applied for leave {start} to {end}",
                            ref_id=lv.id,
                            is_read=False,
                        )
                    )
                    counts["notifications_added"] += 1

        # 6. Sample Attendance Records (last 10 working days)
        weekdays = _last_weekdays(10)
        for i, f in enumerate(DEMO_FACULTY):
            fac = faculty_by_email[f["email"]]
            for j, d in enumerate(weekdays):
                exists = db.scalar(
                    select(AttendanceRecord).where(
                        AttendanceRecord.faculty_id == fac.id,
                        AttendanceRecord.date == d,
                    )
                )
                if exists:
                    continue
                if f["email"] == "meenakshi.iyer@college.edu" and d >= today:
                    st, note = "ON_LEAVE", "[Demo] Approved medical leave"
                elif (i + j) % 13 == 0:
                    st, note = "ABSENT", "[Demo] Unplanned absence"
                elif (i + j) % 9 == 0:
                    st, note = "ON_LEAVE", "[Demo] Official academic duty"
                else:
                    st, note = "PRESENT", None
                db.add(
                    AttendanceRecord(
                        faculty_id=fac.id,
                        date=d,
                        status=st,
                        note=note,
                        is_demo=True,
                    )
                )
                counts["attendance_added"] += 1

        # 7. Academic Calendar Events
        demo_events = [
            (
                "Republic Day Holiday",
                "HOLIDAY",
                date(today.year if today.month == 1 and today.day <= 26 else today.year + 1, 1, 26),
                date(today.year if today.month == 1 and today.day <= 26 else today.year + 1, 1, 26),
                "University closed for Republic Day celebrations.",
            ),
            (
                "Mid-Semester Examination Week",
                "EXAM",
                today + timedelta(days=10),
                today + timedelta(days=15),
                "Internal mid-semester assessments for SE, TE, and BE divisions.",
            ),
            (
                "Annual Faculty Review Meeting",
                "EVENT",
                today + timedelta(days=5),
                today + timedelta(days=5),
                "Department heads review teaching plans, workload balance, and lab schedules.",
            ),
            (
                "National Science & Tech Symposium",
                "EVENT",
                today + timedelta(days=21),
                today + timedelta(days=22),
                "Inter-departmental research paper presentations and workshops.",
            ),
            (
                "Final Project Synopsis Submission",
                "DEADLINE",
                today + timedelta(days=18),
                today + timedelta(days=18),
                "Deadline for final-year students to submit approved project synopses.",
            ),
            (
                "Practical Lab Audit & Maintenance",
                "DEADLINE",
                today + timedelta(days=26),
                today + timedelta(days=27),
                "Equipment verification and software updates across CSE, ECE, and ME labs.",
            ),
        ]
        for title, etype, start, end, desc in demo_events:
            exists = db.scalar(select(AcademicEvent).where(AcademicEvent.title == title))
            if not exists:
                db.add(
                    AcademicEvent(
                        title=title,
                        event_type=etype,
                        start_date=start,
                        end_date=end,
                        description=desc,
                        is_demo=True,
                        created_by_id=hod.id if hod else None,
                    )
                )
                counts["events_added"] += 1

        # 8. Sample Student Queries (tagged [Demo])
        demo_queries = [
            (
                "aarav.mehta@college.edu",
                "ananya.deshmukh@college.edu",
                "CS401",
                "Assignment",
                "[Demo] Could you please clarify the evaluation rubric for the Machine Learning mini-project?",
                "SUBMITTED",
            ),
            (
                "ishita.bansal@college.edu",
                "meenakshi.iyer@college.edu",
                "EC301",
                "Timetable",
                "[Demo] Will Thursday's DSP lecture be rescheduled while Ma'am is on leave?",
                "IN_PROGRESS",
            ),
            (
                "rohan.tiwari@college.edu",
                "arvind.patel@college.edu",
                "ME301",
                "Exam / Marks",
                "[Demo] Please confirm which Thermodynamics chapters are included in the mid-semester exam.",
                "SUBMITTED",
            ),
        ]
        for s_email, f_email, subj_code, cat, desc, st in demo_queries:
            stu = students_by_email[s_email]
            fac = faculty_by_email[f_email]
            subj = subjects_by_code[subj_code]
            exists = db.scalar(select(Query).where(Query.student_id == stu.id, Query.description == desc))
            if not exists:
                db.add(
                    Query(
                        student_id=stu.id,
                        faculty_id=fac.id,
                        subject_id=subj.id,
                        category=cat,
                        description=desc,
                        status=st,
                    )
                )
                counts["queries_added"] += 1

        db.commit()
        print("Demo seed complete (non-destructive, idempotent):")
        for k, v in counts.items():
            print(f"  {k}: {v}")
        print(f"Demo accounts password: {DEMO_PASSWORD}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
