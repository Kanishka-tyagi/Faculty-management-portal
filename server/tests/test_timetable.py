from datetime import date, timedelta
import pytest
from .conftest import login

HOD = "hod@college.edu"


@pytest.fixture(autouse=True)
def restore_state(client):
    """Remove lectures and temp faculty a test created, so other tests see the seed data."""
    from app.database import SessionLocal
    from app.models import (TimetableSlot, Substitution, SubstitutionBalance, Leave,
                            Notification, User)
    db = SessionLocal()
    slots_before = {x.id for x in db.query(TimetableSlot)}
    users_before = {x.id for x in db.query(User)}
    db.close()
    yield
    db = SessionLocal()
    new_users = [x.id for x in db.query(User) if x.id not in users_before]
    new_slots = [x.id for x in db.query(TimetableSlot)
                 if x.id not in slots_before or x.faculty_id in new_users]
    if new_slots:
        db.query(Substitution).filter(Substitution.slot_id.in_(new_slots)).delete(synchronize_session=False)
    if new_users:
        db.query(Substitution).filter(
            (Substitution.absent_faculty_id.in_(new_users)) | (Substitution.substitute_id.in_(new_users))
        ).delete(synchronize_session=False)
        db.query(SubstitutionBalance).filter(
            (SubstitutionBalance.owed_by_id.in_(new_users)) | (SubstitutionBalance.owed_to_id.in_(new_users))
        ).delete(synchronize_session=False)
        db.query(Leave).filter(Leave.faculty_id.in_(new_users)).delete(synchronize_session=False)
        db.query(Notification).filter(Notification.user_id.in_(new_users)).delete(synchronize_session=False)
    if new_slots:
        db.query(TimetableSlot).filter(TimetableSlot.id.in_(new_slots)).delete(synchronize_session=False)
    if new_users:
        db.query(User).filter(User.id.in_(new_users)).delete(synchronize_session=False)
    db.commit()
    db.close()


def fresh_faculty(email):
    """A temporary faculty member with no leave history (keeps tests independent of today's date)."""
    from app.database import SessionLocal
    from app.models import User
    from app.security import hash_password
    db = SessionLocal()
    db.add(User(name="Temp " + email.split("@")[0], email=email, role="FACULTY",
                department="CSE", password_hash=hash_password("Password@123")))
    db.commit()
    db.close()
    return email


def auth(client, email):
    return {"Authorization": f"Bearer {login(client, email).json()['token']}"}


def uid(client, email):
    return next(u["id"] for u in client.get("/api/users", headers=auth(client, HOD)).json()
                if u["email"] == email)


def subject_id(client, code="CS302"):
    return next(s["id"] for s in client.get("/api/subjects", headers=auth(client, HOD)).json()
                if s["code"] == code)


def new_slot(client, email, day, period, code="CS302", cls="SE-C", room="R1"):
    return client.post("/api/timetable", headers=auth(client, HOD), json={
        "faculty_id": uid(client, email), "subject_id": subject_id(client, code),
        "day_of_week": day, "period": period, "class_name": cls, "room": room})


def monday(n):
    t = date.today()
    return t + timedelta(days=((7 - t.weekday()) % 7 or 7) + 7 * (30 + 2 * n))


def test_hod_adds_slot_and_blocks_duplicates(client):
    t = fresh_faculty("t0@college.edu")
    r = new_slot(client, t, 3, 6)
    assert r.status_code == 201
    j = r.json()
    assert j["faculty_name"] == "Temp t0" and j["subject_code"] == "CS302" and j["period"] == 6
    assert j["substitutions_created"] is None
    assert new_slot(client, t, 3, 6).status_code == 409                   # same faculty, day, period
    assert new_slot(client, "b@college.edu", 1, 2).status_code == 409     # seeded Mon p2


def test_validation(client):
    for day, period in ((0, 1), (8, 1), (1, 0), (1, 11)):
        assert new_slot(client, "b@college.edu", day, period).status_code == 422
    h = auth(client, HOD)
    ok = {"faculty_id": uid(client, "b@college.edu"), "subject_id": subject_id(client),
          "day_of_week": 5, "period": 5, "class_name": "SE-A"}
    assert client.post("/api/timetable", json={**ok, "faculty_id": uid(client, "s1@college.edu")}, headers=h).status_code == 422
    assert client.post("/api/timetable", json={**ok, "subject_id": 99999}, headers=h).status_code == 422
    assert client.post("/api/timetable", json={**ok, "class_name": ""}, headers=h).status_code == 422


def test_listing_and_permissions(client):
    hod_all = client.get("/api/timetable", headers=auth(client, HOD)).json()
    assert {s["faculty_name"] for s in hod_all} >= {"Faculty A", "Faculty B", "Faculty C"}
    only_a = client.get(f"/api/timetable?faculty_id={uid(client, 'a@college.edu')}", headers=auth(client, HOD)).json()
    assert only_a and all(s["faculty_name"] == "Faculty A" for s in only_a)
    mine = client.get("/api/timetable", headers=auth(client, "b@college.edu")).json()
    assert mine and all(s["faculty_name"] == "Faculty B" for s in mine)
    # a faculty cannot peek at someone else by passing faculty_id
    peek = client.get(f"/api/timetable?faculty_id={uid(client, 'a@college.edu')}", headers=auth(client, "b@college.edu")).json()
    assert all(s["faculty_name"] == "Faculty B" for s in peek)
    assert client.get("/api/timetable", headers=auth(client, "s1@college.edu")).status_code == 403
    assert client.get("/api/timetable").status_code == 401
    body = {"faculty_id": 1, "subject_id": 1, "day_of_week": 1, "period": 1, "class_name": "X"}
    assert client.post("/api/timetable", json=body, headers=auth(client, "a@college.edu")).status_code == 403
    assert client.patch("/api/timetable/1", json={"room": "Z"}, headers=auth(client, "a@college.edu")).status_code == 403
    assert client.delete("/api/timetable/1", headers=auth(client, "a@college.edu")).status_code == 403


def test_edit_slot_and_conflict(client):
    h = auth(client, HOD)
    t = fresh_faculty("t1@college.edu")
    mine = new_slot(client, t, 6, 2).json()                               # Saturday p2
    r = client.patch(f"/api/timetable/{mine['id']}", json={"room": "Lab 2", "class_name": "SE-D"}, headers=h)
    assert r.status_code == 200 and r.json()["room"] == "Lab 2" and r.json()["class_name"] == "SE-D"
    other = new_slot(client, t, 1, 2).json()                              # a second lecture of theirs
    r = client.patch(f"/api/timetable/{mine['id']}", json={"day_of_week": 1, "period": 2}, headers=h)
    assert r.status_code == 409                                           # already has Mon p2
    r = client.patch(f"/api/timetable/{mine['id']}", json={"period": 3}, headers=h)
    assert r.status_code == 200 and r.json()["period"] == 3, r.json()   # free slot: allowed
    assert client.patch("/api/timetable/99999", json={"room": "x"}, headers=h).status_code == 404


def test_delete_rules(client):
    h = auth(client, HOD)
    created = new_slot(client, fresh_faculty("t2@college.edu"), 5, 4).json()
    assert client.delete(f"/api/timetable/{created['id']}", headers=h).status_code == 204
    assert client.delete(f"/api/timetable/{created['id']}", headers=h).status_code == 404

    # a lecture that has substitution records can be edited but not deleted or moved
    t3 = fresh_faculty("t3@college.edu")
    slot = new_slot(client, t3, 7, 5).json()                               # Sunday p5
    sat = monday(23) + timedelta(days=6)
    lid = client.post("/api/leaves", json={"start_date": sat.isoformat(), "end_date": sat.isoformat(),
                      "reason": "Personal work"}, headers=auth(client, t3)).json()["id"]
    res = client.patch(f"/api/leaves/{lid}", json={"action": "approve"}, headers=h).json()
    assert res["affected_lectures"] == 1
    assert client.delete(f"/api/timetable/{slot['id']}", headers=h).status_code == 409
    assert client.patch(f"/api/timetable/{slot['id']}", json={"period": 6}, headers=h).status_code == 409
    assert client.patch(f"/api/timetable/{slot['id']}", json={"room": "R-9"}, headers=h).status_code == 200


def test_cannot_add_lecture_where_faculty_is_already_substituting(client):
    h = auth(client, HOD)
    m = monday(21)
    lid = client.post("/api/leaves", json={"start_date": m.isoformat(), "end_date": m.isoformat(),
                      "reason": "Personal work"}, headers=auth(client, "a@college.edu")).json()["id"]
    client.patch(f"/api/leaves/{lid}", json={"action": "approve"}, headers=h)
    sub = client.get(f"/api/substitutions?leave_id={lid}", headers=h).json()[0]
    assert client.patch(f"/api/substitutions/{sub['id']}", json={"action": "confirm"}, headers=h).status_code == 200
    email = {"Faculty B": "b@college.edu", "Faculty C": "c@college.edu"}[sub["substitute_name"]]
    r = new_slot(client, email, 1, 1)             # Monday period 1 = when they are substituting
    assert r.status_code == 409 and "substituting" in r.json()["detail"]


def test_new_lecture_inside_approved_leave_gets_cover(client):
    h = auth(client, HOD)
    m = monday(22)
    lid = client.post("/api/leaves", json={"start_date": m.isoformat(),
                      "end_date": (m + timedelta(days=1)).isoformat(), "reason": "Personal work"},
                      headers=auth(client, "a@college.edu")).json()["id"]
    client.patch(f"/api/leaves/{lid}", json={"action": "approve"}, headers=h)
    assert len(client.get(f"/api/substitutions?leave_id={lid}", headers=h).json()) == 1   # only Mon p1

    r = new_slot(client, "a@college.edu", 2, 3, code="CS301")   # Tuesday, inside the leave
    assert r.status_code == 201 and r.json()["substitutions_created"] >= 1
    subs = client.get(f"/api/substitutions?leave_id={lid}", headers=h).json()
    tue = next(s for s in subs if s["period"] == 3)
    assert tue["date"] == (m + timedelta(days=1)).isoformat() and tue["status"] == "PROPOSED"


def test_subjects(client):
    h = auth(client, HOD)
    r = client.post("/api/subjects", json={"code": "cs401", "name": "Machine Learning"}, headers=h)
    assert r.status_code == 201 and r.json()["code"] == "CS401"
    assert client.post("/api/subjects", json={"code": "CS401", "name": "Dup"}, headers=h).status_code == 409
    assert client.post("/api/subjects", json={"code": "X", "name": "Y"}, headers=h).status_code == 422
    assert client.post("/api/subjects", json={"code": "CS402", "name": "Nope"}, headers=auth(client, "a@college.edu")).status_code == 403
    assert any(s["code"] == "CS401" for s in client.get("/api/subjects", headers=auth(client, "s1@college.edu")).json())
