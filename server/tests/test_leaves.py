from datetime import date, timedelta
from .conftest import login


def auth(client, email):
    return {"Authorization": f"Bearer {login(client, email).json()['token']}"}


def d(days):
    return (date.today() + timedelta(days=days)).isoformat()


def body(start, end, reason="Family function"):
    return {"start_date": d(start), "end_date": d(end), "reason": reason}


def test_faculty_can_apply_pending(client):
    r = client.post("/api/leaves", json=body(10, 12), headers=auth(client, "a@college.edu"))
    assert r.status_code == 201
    assert r.json()["status"] == "PENDING" and r.json()["faculty_name"] == "Faculty A"


def test_end_before_start_rejected(client):
    r = client.post("/api/leaves", json=body(30, 28), headers=auth(client, "a@college.edu"))
    assert r.status_code == 422


def test_past_start_rejected(client):
    r = client.post("/api/leaves", json=body(-3, 1), headers=auth(client, "a@college.edu"))
    assert r.status_code == 422


def test_missing_or_short_reason_rejected(client):
    h = auth(client, "a@college.edu")
    assert client.post("/api/leaves", json={"start_date": d(40), "end_date": d(41)}, headers=h).status_code == 422
    assert client.post("/api/leaves", json=body(40, 41, "x"), headers=h).status_code == 422


def test_overlapping_leave_conflict(client):
    h = auth(client, "b@college.edu")
    assert client.post("/api/leaves", json=body(50, 53), headers=h).status_code == 201
    assert client.post("/api/leaves", json=body(52, 55), headers=h).status_code == 409


def test_student_and_hod_cannot_apply(client):
    assert client.post("/api/leaves", json=body(60, 61), headers=auth(client, "s1@college.edu")).status_code == 403
    assert client.post("/api/leaves", json=body(60, 61), headers=auth(client, "hod@college.edu")).status_code == 403


def test_apply_requires_login(client):
    assert client.post("/api/leaves", json=body(70, 71)).status_code == 401


def test_faculty_sees_only_own_leaves(client):
    client.post("/api/leaves", json=body(80, 81), headers=auth(client, "c@college.edu"))
    mine = client.get("/api/leaves", headers=auth(client, "c@college.edu")).json()
    assert mine and all(l["faculty_name"] == "Faculty C" for l in mine)


def test_hod_sees_all_and_can_filter(client):
    h = auth(client, "hod@college.edu")
    names = {l["faculty_name"] for l in client.get("/api/leaves", headers=h).json()}
    assert len(names) >= 2
    pend = client.get("/api/leaves?status=PENDING", headers=h).json()
    assert pend and all(l["status"] == "PENDING" for l in pend)
    assert client.get("/api/leaves?status=BOGUS", headers=h).status_code == 422


def test_student_cannot_list_leaves(client):
    assert client.get("/api/leaves", headers=auth(client, "s1@college.edu")).status_code == 403


def test_hod_gets_notified_on_apply(client):
    from app.database import SessionLocal
    from app.models import Notification, User
    db = SessionLocal()
    hod = db.query(User).filter_by(email="hod@college.edu").one()
    n = db.query(Notification).filter_by(user_id=hod.id, type="LEAVE_REQUEST").count()
    db.close()
    assert n >= 1


# ---------- HOD decision (PB03) ----------
def make_leave(client, email, start, end):
    r = client.post("/api/leaves", json=body(start, end), headers=auth(client, email))
    assert r.status_code == 201
    return r.json()["id"]


def decide(client, leave_id, payload, email="hod@college.edu"):
    return client.patch(f"/api/leaves/{leave_id}", json=payload, headers=auth(client, email))


def test_hod_approves_leave(client):
    lid = make_leave(client, "a@college.edu", 100, 101)
    r = decide(client, lid, {"action": "approve", "note": "Enjoy"})
    assert r.status_code == 200
    j = r.json()
    assert j["status"] == "APPROVED" and j["decision_note"] == "Enjoy" and j["decided_at"]


def test_hod_rejects_leave(client):
    lid = make_leave(client, "a@college.edu", 110, 111)
    r = decide(client, lid, {"action": "reject", "note": "Exams that week"})
    assert r.status_code == 200 and r.json()["status"] == "REJECTED"


def test_cannot_decide_twice(client):
    lid = make_leave(client, "b@college.edu", 120, 121)
    assert decide(client, lid, {"action": "approve"}).status_code == 200
    assert decide(client, lid, {"action": "reject"}).status_code == 409


def test_faculty_cannot_decide(client):
    lid = make_leave(client, "c@college.edu", 130, 131)
    assert decide(client, lid, {"action": "approve"}, "c@college.edu").status_code == 403
    assert decide(client, lid, {"action": "approve"}, "s1@college.edu").status_code == 403


def test_decision_unknown_leave_404_and_bad_action_422(client):
    assert decide(client, 99999, {"action": "approve"}).status_code == 404
    lid = make_leave(client, "c@college.edu", 140, 141)
    assert decide(client, lid, {"action": "maybe"}).status_code == 422


def test_faculty_notified_of_decision(client):
    from app.database import SessionLocal
    from app.models import Notification, User
    lid = make_leave(client, "c@college.edu", 150, 151)
    decide(client, lid, {"action": "approve"})
    db = SessionLocal()
    c = db.query(User).filter_by(email="c@college.edu").one()
    n = db.query(Notification).filter_by(user_id=c.id, type="LEAVE_DECISION", ref_id=lid).one()
    db.close()
    assert "approved" in n.message


def test_rejected_leave_frees_the_dates(client):
    lid = make_leave(client, "b@college.edu", 160, 162)
    decide(client, lid, {"action": "reject"})
    r = client.post("/api/leaves", json=body(160, 162), headers=auth(client, "b@college.edu"))
    assert r.status_code == 201
