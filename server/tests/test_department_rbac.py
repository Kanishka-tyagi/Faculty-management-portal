"""Strict backend department isolation & SUPER_ADMIN RBAC tests."""
from datetime import date, timedelta
import pytest
from .conftest import login

SUPER = "admin@college.edu"
CSE_HOD = "hod@college.edu"
ECE_HOD = "ece.hod@college.edu"
CSE_FAC = "a@college.edu"
ECE_FAC = "meenakshi.iyer@college.edu"
CSE_STU = "s1@college.edu"
PW = "Password@123"


@pytest.fixture(scope="module")
def seeded_demo(client):
    from app import seed_demo
    from app.database import SessionLocal
    from app.models import (AcademicEvent, AttendanceRecord, FacultyProfile, Leave,
                            Notification, Query, Subject, TimetableSlot, User)
    db = SessionLocal()
    snap = {
        "users": {x.id for x in db.query(User)},
        "subjects": {x.id for x in db.query(Subject)},
        "slots": {x.id for x in db.query(TimetableSlot)},
        "leaves": {x.id for x in db.query(Leave)},
        "queries": {x.id for x in db.query(Query)},
        "notifs": {x.id for x in db.query(Notification)},
        "profiles": {x.id for x in db.query(FacultyProfile)},
        "att": {x.id for x in db.query(AttendanceRecord)},
        "events": {x.id for x in db.query(AcademicEvent)},
    }
    db.close()

    seed_demo.main()
    yield

    db = SessionLocal()
    for model, key in (
        (AttendanceRecord, "att"),
        (FacultyProfile, "profiles"),
        (AcademicEvent, "events"),
        (Notification, "notifs"),
        (Query, "queries"),
        (Leave, "leaves"),
        (TimetableSlot, "slots"),
        (Subject, "subjects"),
        (User, "users"),
    ):
        ids = [x.id for x in db.query(model) if x.id not in snap[key]]
        if ids:
            db.query(model).filter(model.id.in_(ids)).delete(synchronize_session=False)
    db.commit()
    db.close()


def auth(client, email):
    r = login(client, email, PW)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def uid(client, headers, email):
    return next(u["id"] for u in client.get("/api/users", headers=headers).json() if u["email"] == email)


def test_super_admin_sees_all_departments(client, seeded_demo):
    sa = auth(client, SUPER)
    depts = {d["department"] for d in client.get("/api/reports/departments", headers=sa).json()}
    assert {"CSE", "ECE", "ME"} <= depts

    tt_all = client.get("/api/timetable", headers=sa).json()
    assert {s["department"] for s in tt_all} >= {"CSE", "ECE", "ME"}

    tt_ece = client.get("/api/timetable?department=ECE", headers=sa).json()
    assert tt_ece and all(s["department"] == "ECE" for s in tt_ece)

    fac_all = client.get("/api/reports/faculty-directory", headers=sa).json()
    assert {f["department"] for f in fac_all} >= {"CSE", "ECE", "ME"}


def test_hod_strictly_isolated_to_own_department(client, seeded_demo):
    sa = auth(client, SUPER)
    cse_h = auth(client, CSE_HOD)
    ece_h = auth(client, ECE_HOD)

    ece_fac_id = uid(client, sa, ECE_FAC)
    ece_subj = next(s["id"] for s in client.get("/api/subjects?department=ECE", headers=sa).json() if s["department"] == "ECE")
    ece_slot = client.get("/api/timetable?department=ECE", headers=sa).json()[0]

    # Listing only returns own department
    cse_tt = client.get("/api/timetable", headers=cse_h).json()
    assert cse_tt and all(s["department"] == "CSE" for s in cse_tt)

    ece_tt = client.get("/api/timetable", headers=ece_h).json()
    assert ece_tt and all(s["department"] == "ECE" for s in ece_tt)

    cse_users = client.get("/api/users", headers=cse_h).json()
    assert cse_users and all(u["department"] == "CSE" for u in cse_users)

    cse_dir = client.get("/api/reports/faculty-directory", headers=cse_h).json()
    assert cse_dir and all(f["department"] == "CSE" for f in cse_dir)

    cse_depts = client.get("/api/reports/departments", headers=cse_h).json()
    assert [d["department"] for d in cse_depts] == ["CSE"]

    # Attempting to bypass via query param -> 403 Forbidden
    for path in (
        "/api/timetable?department=ECE",
        "/api/timetable/conflicts?department=ECE",
        "/api/users?department=ECE",
        "/api/users/faculty?department=ECE",
        "/api/subjects?department=ECE",
        "/api/leaves?department=ECE",
        "/api/substitutions?department=ECE",
        "/api/attendance?department=ECE",
        "/api/reports/departments?department=ECE",
        "/api/reports/faculty-directory?department=ECE",
        "/api/reports/faculty-workload?department=ECE",
        "/api/reports/summary?department=ECE",
    ):
        assert client.get(path, headers=cse_h).status_code == 403, f"Expected 403 for {path}"

    # Attempting to access ECE records by ID -> 403 Forbidden
    assert client.get(f"/api/timetable?faculty_id={ece_fac_id}", headers=cse_h).status_code == 403
    assert client.patch(f"/api/timetable/{ece_slot['id']}", json={"room": "HACK"}, headers=cse_h).status_code == 403
    assert client.delete(f"/api/timetable/{ece_slot['id']}", headers=cse_h).status_code == 403
    assert client.post("/api/timetable", json={
        "faculty_id": ece_fac_id, "subject_id": ece_subj, "day_of_week": 6, "period": 5, "class_name": "X"
    }, headers=cse_h).status_code == 403
    assert client.post("/api/attendance", json={
        "faculty_id": ece_fac_id, "date": date.today().isoformat(), "status": "PRESENT"
    }, headers=cse_h).status_code == 403
    assert client.patch(f"/api/users/{ece_fac_id}/password", json={"new_password": "NewPassword1"}, headers=cse_h).status_code == 403
    assert client.post("/api/users", json={
        "name": "Bad Admin", "email": "bad.admin@college.edu", "role": "SUPER_ADMIN", "password": PW
    }, headers=cse_h).status_code == 403


def test_faculty_and_student_isolation(client, seeded_demo):
    cse_f = auth(client, CSE_FAC)
    cse_s = auth(client, CSE_STU)

    # Faculty sees only own timetable, own profile, and gets 403 on other dept params
    own_tt = client.get("/api/timetable", headers=cse_f).json()
    assert own_tt and all(s["faculty_name"] == "Faculty A" for s in own_tt)

    own_dir = client.get("/api/reports/faculty-directory", headers=cse_f).json()
    assert len(own_dir) == 1 and own_dir[0]["email"] == CSE_FAC

    assert client.get("/api/reports/faculty-directory?department=ECE", headers=cse_f).status_code == 403
    assert client.get("/api/users/faculty?department=ECE", headers=cse_f).status_code == 403

    # Student only sees own department faculty/subjects
    stu_fac = client.get("/api/users/faculty", headers=cse_s).json()
    assert stu_fac and all(f["department"] == "CSE" for f in stu_fac)
    assert client.get("/api/users/faculty?department=ECE", headers=cse_s).status_code == 403
    assert client.get("/api/subjects?department=ECE", headers=cse_s).status_code == 403
    assert client.get("/api/reports/faculty-directory", headers=cse_s).status_code == 403
