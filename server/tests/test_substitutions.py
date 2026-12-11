"""Seed timetable: A Mon p1 + Wed p2 (Software Eng); B Mon p2 (Databases); C Tue p1 (Databases).
Each test uses its own far-future week so tests do not interfere with each other."""
from datetime import date, timedelta
from .conftest import login

HOD = "hod@college.edu"


def auth(client, email):
    return {"Authorization": f"Bearer {login(client, email).json()['token']}"}


def monday(n):
    t = date.today()
    return t + timedelta(days=((7 - t.weekday()) % 7 or 7) + 7 * (30 + 2 * n))


def apply_leave(client, email, start, end):
    r = client.post("/api/leaves", json={"start_date": start.isoformat(),
                    "end_date": end.isoformat(), "reason": "Personal work"},
                    headers=auth(client, email))
    assert r.status_code == 201, r.text
    return r.json()["id"]


def approve(client, lid):
    r = client.patch(f"/api/leaves/{lid}", json={"action": "approve"}, headers=auth(client, HOD))
    assert r.status_code == 200, r.text
    return r.json()


def subs(client, lid):
    return client.get(f"/api/substitutions?leave_id={lid}", headers=auth(client, HOD)).json()


def act(client, sid, payload):
    return client.patch(f"/api/substitutions/{sid}", json=payload, headers=auth(client, HOD))


def user_id(client, email):
    return next(u["id"] for u in client.get("/api/users", headers=auth(client, HOD)).json()
                if u["email"] == email)


def balance(client, debtor_email, creditor_email):
    d, c = user_id(client, debtor_email), user_id(client, creditor_email)
    rows = client.get("/api/balances", headers=auth(client, HOD)).json()
    return next((b["count"] for b in rows if b["owed_by_id"] == d and b["owed_to_id"] == c), 0)


def notif_count(email, type_, ref_id):
    from app.database import SessionLocal
    from app.models import Notification, User
    db = SessionLocal()
    uid = db.query(User).filter_by(email=email).one().id
    n = db.query(Notification).filter_by(user_id=uid, type=type_, ref_id=ref_id).count()
    db.close()
    return n


def test_approval_creates_proposals_and_spreads_load(client):
    m = monday(0)
    lid = apply_leave(client, "a@college.edu", m, m + timedelta(days=2))  # Mon-Wed
    res = approve(client, lid)
    assert res["status"] == "APPROVED" and res["affected_lectures"] == 2
    s = subs(client, lid)
    assert [(x["period"], x["subject_name"], x["status"]) for x in s] == \
        [(1, "Software Engineering", "PROPOSED"), (2, "Software Engineering", "PROPOSED")]
    assert {x["substitute_name"] for x in s} == {"Faculty B", "Faculty C"}  # fairness: split
    assert all(x["proposed_by_system"] for x in s)


def test_faculty_on_leave_is_not_proposed(client):
    m = monday(1)
    approve(client, apply_leave(client, "b@college.edu", m, m))            # B off Monday
    lid = apply_leave(client, "a@college.edu", m, m)
    approve(client, lid)
    assert subs(client, lid)[0]["substitute_name"] == "Faculty C"


def test_confirm_notifies_updates_ledger_and_shows_duty(client):
    m = monday(2)
    lid = apply_leave(client, "a@college.edu", m, m)
    approve(client, lid)
    s = subs(client, lid)[0]
    assert s["status"] == "PROPOSED"
    # nothing is announced before the HOD confirms
    assert notif_count("b@college.edu", "SUBSTITUTION_ASSIGNED", s["id"]) == 0

    before = balance(client, "a@college.edu", "b@college.edu")
    r = act(client, s["id"], {"action": "confirm"})
    assert r.status_code == 200 and r.json()["status"] == "CONFIRMED"
    sub_email = {"Faculty B": "b@college.edu", "Faculty C": "c@college.edu"}[r.json()["substitute_name"]]
    assert notif_count(sub_email, "SUBSTITUTION_ASSIGNED", s["id"]) == 1
    assert notif_count("a@college.edu", "SUBSTITUTION_ASSIGNED", s["id"]) == 1

    duties = client.get("/api/substitutions/my-duties", headers=auth(client, sub_email)).json()
    assert any(d["id"] == s["id"] for d in duties)
    assert balance(client, "a@college.edu", sub_email) >= 1
    assert act(client, s["id"], {"action": "confirm"}).status_code == 409   # not twice


def test_payback_prefers_faculty_who_owes_the_absent_one(client):
    m1, m2 = monday(3), monday(4)
    # A is absent, B covers (forced) -> A now owes B one lecture
    l1 = apply_leave(client, "a@college.edu", m1, m1)
    approve(client, l1)
    sid = subs(client, l1)[0]["id"]
    b_id = user_id(client, "b@college.edu")
    assert act(client, sid, {"action": "change", "substitute_id": b_id}).status_code == 200
    owed = balance(client, "a@college.edu", "b@college.edu")
    assert owed >= 1

    # later B is absent: A should be the first choice (even though C teaches the same subject)
    l2 = apply_leave(client, "b@college.edu", m2, m2)
    approve(client, l2)
    s2 = subs(client, l2)[0]
    assert s2["substitute_name"] == "Faculty A"
    cands = client.get(f"/api/substitutions/{s2['id']}/candidates", headers=auth(client, HOD)).json()
    assert cands[0]["name"] == "Faculty A" and cands[0]["owes_absent"] >= 1

    assert act(client, s2["id"], {"action": "confirm"}).status_code == 200
    assert balance(client, "a@college.edu", "b@college.edu") == owed - 1   # debt paid back


def test_reject_then_manual_change(client):
    m = monday(5)
    lid = apply_leave(client, "a@college.edu", m, m)
    approve(client, lid)
    sid = subs(client, lid)[0]["id"]
    r = act(client, sid, {"action": "reject"}).json()
    assert r["status"] == "UNASSIGNED" and r["substitute_id"] is None
    assert act(client, sid, {"action": "confirm"}).status_code == 409        # nothing to confirm

    c_id = user_id(client, "c@college.edu")
    r = act(client, sid, {"action": "change", "substitute_id": c_id})
    assert r.status_code == 200
    j = r.json()
    assert j["status"] == "CONFIRMED" and j["substitute_name"] == "Faculty C" and not j["proposed_by_system"]
    assert notif_count("c@college.edu", "SUBSTITUTION_ASSIGNED", sid) == 1


def test_invalid_assignments_are_rejected(client):
    m = monday(6)
    lid = apply_leave(client, "a@college.edu", m, m)
    approve(client, lid)
    sid = subs(client, lid)[0]["id"]
    assert act(client, sid, {"action": "change", "substitute_id": user_id(client, "a@college.edu")}).status_code == 409
    assert act(client, sid, {"action": "change", "substitute_id": user_id(client, "s1@college.edu")}).status_code == 409
    assert act(client, sid, {"action": "change", "substitute_id": user_id(client, HOD)}).status_code == 409
    assert act(client, sid, {"action": "change"}).status_code == 422
    assert act(client, 99999, {"action": "confirm"}).status_code == 404
    names = [c["name"] for c in client.get(f"/api/substitutions/{sid}/candidates",
             headers=auth(client, HOD)).json()]
    assert "Faculty A" not in names and set(names) == {"Faculty B", "Faculty C"}


def test_confirm_all(client):
    m = monday(7)
    lid = apply_leave(client, "a@college.edu", m, m + timedelta(days=2))
    approve(client, lid)
    r = client.post(f"/api/substitutions/confirm-all?leave_id={lid}", headers=auth(client, HOD))
    assert r.json() == {"confirmed": 2, "skipped": []}
    assert all(x["status"] == "CONFIRMED" for x in subs(client, lid))
    r = client.post(f"/api/substitutions/confirm-all?leave_id={lid}", headers=auth(client, HOD))
    assert r.json()["confirmed"] == 0


def test_substitute_later_goes_on_leave_is_reassigned(client):
    m = monday(8)
    lid = apply_leave(client, "a@college.edu", m, m)
    approve(client, lid)
    sid = subs(client, lid)[0]["id"]
    b_id = user_id(client, "b@college.edu")
    act(client, sid, {"action": "change", "substitute_id": b_id})
    owed = balance(client, "a@college.edu", "b@college.edu")

    approve(client, apply_leave(client, "b@college.edu", m, m))              # B now on leave
    s = subs(client, lid)[0]
    assert s["substitute_name"] == "Faculty C" and s["status"] == "PROPOSED"  # needs HOD re-confirm
    assert notif_count("b@college.edu", "SUBSTITUTION_CANCELLED", sid) == 1
    assert balance(client, "a@college.edu", "b@college.edu") == owed - 1     # ledger reversed


def test_weekend_leave_affects_nothing(client):
    m = monday(9)
    lid = apply_leave(client, "a@college.edu", m + timedelta(days=5), m + timedelta(days=6))
    assert approve(client, lid)["affected_lectures"] == 0
    assert subs(client, lid) == []


def test_reject_leave_creates_no_substitutions(client):
    m = monday(10)
    lid = apply_leave(client, "a@college.edu", m, m)
    r = client.patch(f"/api/leaves/{lid}", json={"action": "reject"}, headers=auth(client, HOD))
    assert r.json()["affected_lectures"] is None
    assert subs(client, lid) == []


def test_permissions(client):
    for email in ("a@college.edu", "s1@college.edu"):
        h = auth(client, email)
        assert client.get("/api/substitutions", headers=h).status_code == 403
        assert client.get("/api/substitutions/1/candidates", headers=h).status_code == 403
        assert client.patch("/api/substitutions/1", json={"action": "confirm"}, headers=h).status_code == 403
        assert client.post("/api/substitutions/confirm-all?leave_id=1", headers=h).status_code == 403
    assert client.get("/api/substitutions/my-duties", headers=auth(client, "s1@college.edu")).status_code == 403
    assert client.get("/api/substitutions/my-duties", headers=auth(client, HOD)).status_code == 403
    assert client.get("/api/balances", headers=auth(client, "a@college.edu")).status_code == 200
    assert client.get("/api/balances", headers=auth(client, "s1@college.edu")).status_code == 403
    assert client.get("/api/substitutions").status_code == 401


def test_conflicts_never_double_book(client):
    """Keep this test last: it temporarily gives C a Monday period-1 lecture."""
    from app.database import SessionLocal
    from app.models import TimetableSlot, User, Subject
    db = SessionLocal()
    c = db.query(User).filter_by(email="c@college.edu").one()
    subj = db.query(Subject).filter_by(code="CS302").one()
    slot = TimetableSlot(faculty_id=c.id, subject_id=subj.id, day_of_week=1, period=1, class_name="SE-B")
    db.add(slot); db.commit(); slot_id = slot.id; db.close()
    try:
        m = monday(11)
        l1 = apply_leave(client, "a@college.edu", m, m)
        approve(client, l1)
        s1 = subs(client, l1)[0]
        assert s1["substitute_name"] == "Faculty B"        # C teaches at that time -> excluded

        l2 = apply_leave(client, "c@college.edu", m, m)     # C absent too, same period
        res = approve(client, l2)
        assert res["affected_lectures"] == 1
        s2 = subs(client, l2)[0]
        # A is on leave, B already holds period 1 -> nobody is free
        assert s2["status"] == "UNASSIGNED" and s2["substitute_id"] is None
        assert client.get(f"/api/substitutions/{s2['id']}/candidates",
                          headers=auth(client, HOD)).json() == []
    finally:
        db = SessionLocal()
        db.query(TimetableSlot).filter_by(id=slot_id).delete()
        db.commit(); db.close()
