"""User management, password change, leave cancel, search and reports."""
from datetime import date, timedelta
import pytest
from .conftest import login

HOD = "hod@college.edu"
PW = "Welcome123"


@pytest.fixture(autouse=True)
def restore_state(client):
    """Delete the users, lectures and records a test created, so other tests see the seed data."""
    from app.database import SessionLocal
    from app.models import (TimetableSlot, Substitution, SubstitutionBalance, Leave, Notification,
                            Query, QueryResponse, User)
    db = SessionLocal()
    slots_before = {x.id for x in db.query(TimetableSlot)}
    users_before = {x.id for x in db.query(User)}
    queries_before = {x.id for x in db.query(Query)}
    db.close()
    yield
    db = SessionLocal()
    new_users = [x.id for x in db.query(User) if x.id not in users_before]
    new_slots = [x.id for x in db.query(TimetableSlot) if x.id not in slots_before or x.faculty_id in new_users]
    new_queries = [x.id for x in db.query(Query) if x.id not in queries_before]
    if new_queries:
        db.query(QueryResponse).filter(QueryResponse.query_id.in_(new_queries)).delete(synchronize_session=False)
        db.query(Query).filter(Query.id.in_(new_queries)).delete(synchronize_session=False)
    if new_slots:
        db.query(Substitution).filter(Substitution.slot_id.in_(new_slots)).delete(synchronize_session=False)
    if new_users:
        db.query(Substitution).filter((Substitution.absent_faculty_id.in_(new_users)) | (Substitution.substitute_id.in_(new_users))).delete(synchronize_session=False)
        db.query(SubstitutionBalance).filter((SubstitutionBalance.owed_by_id.in_(new_users)) | (SubstitutionBalance.owed_to_id.in_(new_users))).delete(synchronize_session=False)
        db.query(Leave).filter(Leave.faculty_id.in_(new_users)).delete(synchronize_session=False)
        db.query(Notification).filter(Notification.user_id.in_(new_users)).delete(synchronize_session=False)
    if new_slots:
        db.query(TimetableSlot).filter(TimetableSlot.id.in_(new_slots)).delete(synchronize_session=False)
    if new_users:
        db.query(User).filter(User.id.in_(new_users)).delete(synchronize_session=False)
    db.commit()
    db.close()


def auth(client, email, password="Password@123"):
    return {"Authorization": f"Bearer {login(client, email, password).json()['token']}"}


def monday(n):
    t = date.today()
    return t + timedelta(days=((7 - t.weekday()) % 7 or 7) + 7 * (30 + 2 * n))


def make_user(client, email, name="Temp User", role="FACULTY", password=PW, department="CSE"):
    r = client.post("/api/users", headers=auth(client, HOD), json={
        "name": name, "email": email, "role": role, "department": department, "password": password})
    assert r.status_code == 201, r.text
    return r.json()


def apply(client, email, start, end, reason="Personal work", password=PW):
    r = client.post("/api/leaves", json={"start_date": start.isoformat(), "end_date": end.isoformat(),
                    "reason": reason}, headers=auth(client, email, password))
    assert r.status_code == 201, r.text
    return r.json()["id"]


def decide(client, lid, action):
    return client.patch(f"/api/leaves/{lid}", json={"action": action}, headers=auth(client, HOD))


# ------------------------------------------------------------ user management
def test_hod_creates_user_who_can_log_in(client):
    j = make_user(client, "  NewTeacher@College.edu ", name="  New Teacher ")
    assert j["email"] == "newteacher@college.edu" and j["name"] == "New Teacher"
    assert j["role"] == "FACULTY" and "password" not in str(j).lower() and "hash" not in str(j).lower()
    r = login(client, "newteacher@college.edu", PW)
    assert r.status_code == 200 and r.json()["user"]["role"] == "FACULTY"
    found = client.get("/api/users?search=newteacher", headers=auth(client, HOD)).json()
    assert [u["email"] for u in found] == ["newteacher@college.edu"]


def test_create_user_validation(client):
    h = auth(client, HOD)
    ok = {"name": "Valid Name", "email": "valid1@college.edu", "role": "STUDENT", "password": PW}
    post = lambda **kw: client.post("/api/users", json={**ok, **kw}, headers=h).status_code
    assert post(email="a@college.edu") == 409                       # already exists (seeded Faculty A)
    assert post(email="A@COLLEGE.EDU") == 409                       # same email in other case
    assert post(role="ADMIN") == 422
    assert post(password="Short1") == 422                           # under 8 characters
    assert post(password="onlyletters") == 422                      # no number
    assert post(password="12345678") == 422                         # no letter
    assert post(email="not-an-email") == 422
    assert post(email="no@dot") == 422
    assert post(name="A") == 422
    assert client.post("/api/users", json={"name": "No Role", "email": "x1@college.edu", "password": PW}, headers=h).status_code == 422
    assert post() == 201                                            # and a valid one works


def test_only_hod_manages_users(client):
    body = {"name": "Nope Nope", "email": "nope1@college.edu", "role": "STUDENT", "password": PW}
    for who in ("a@college.edu", "s1@college.edu"):
        assert client.post("/api/users", json=body, headers=auth(client, who)).status_code == 403
        assert client.patch("/api/users/1/password", json={"new_password": PW}, headers=auth(client, who)).status_code == 403
    assert client.post("/api/users", json=body).status_code == 401
    assert client.patch("/api/users/1/password", json={"new_password": PW}).status_code == 401


def test_user_search_and_role_filter(client):
    make_user(client, "findme.zeta@college.edu", name="Zeta Findable")
    h = auth(client, HOD)
    by_name = client.get("/api/users?search=ZETA FIND", headers=h).json()
    assert [u["name"] for u in by_name] == ["Zeta Findable"]                 # case-insensitive
    assert [u["email"] for u in client.get("/api/users?search=findme.zeta", headers=h).json()] == ["findme.zeta@college.edu"]
    students = client.get("/api/users?role=STUDENT", headers=h).json()
    assert students and all(u["role"] == "STUDENT" for u in students)
    assert client.get("/api/users?search=zzzz-no-such-person", headers=h).json() == []
    assert client.get("/api/users?role=BOSS", headers=h).status_code == 422


def test_hod_resets_password(client):
    u = make_user(client, "resetme@college.edu")
    h = auth(client, HOD)
    assert client.patch(f"/api/users/{u['id']}/password", json={"new_password": "Fresh4567"}, headers=h).status_code == 200
    assert login(client, "resetme@college.edu", PW).status_code == 401           # old one is dead
    assert login(client, "resetme@college.edu", "Fresh4567").status_code == 200
    assert client.patch(f"/api/users/{u['id']}/password", json={"new_password": "weak"}, headers=h).status_code == 422
    assert client.patch(f"/api/users/{u['id']}/password", json={"new_password": "nodigitshere"}, headers=h).status_code == 422
    assert client.patch("/api/users/99999/password", json={"new_password": "Fresh4567"}, headers=h).status_code == 404


# ------------------------------------------------------------ change own password
def test_change_own_password(client):
    make_user(client, "changer@college.edu", role="STUDENT")
    h = auth(client, "changer@college.edu", PW)
    path = "/api/auth/change-password"
    assert client.post(path, json={"current_password": "wrong", "new_password": "Another789"}, headers=h).status_code == 400
    assert client.post(path, json={"current_password": PW, "new_password": PW}, headers=h).status_code == 422
    assert client.post(path, json={"current_password": PW, "new_password": "short1"}, headers=h).status_code == 422
    assert client.post(path, json={"current_password": PW, "new_password": "lettersonly"}, headers=h).status_code == 422
    assert client.post(path, json={"new_password": "Another789"}, headers=h).status_code == 422
    assert client.post(path, json={"current_password": PW, "new_password": "Another789"}).status_code == 401
    assert login(client, "changer@college.edu", PW).status_code == 200          # nothing changed yet
    assert client.post(path, json={"current_password": PW, "new_password": "Another789"}, headers=h).status_code == 200
    assert login(client, "changer@college.edu", PW).status_code == 401
    assert login(client, "changer@college.edu", "Another789").status_code == 200


# ------------------------------------------------------------ cancel own pending leave
def test_faculty_cancels_pending_leave(client):
    make_user(client, "canceller@college.edu", name="Cancel Faculty")
    m = monday(30)
    lid = apply(client, "canceller@college.edu", m, m + timedelta(days=1))
    h = auth(client, "canceller@college.edu", PW)
    r = client.post(f"/api/leaves/{lid}/cancel", headers=h)
    assert r.status_code == 200 and r.json()["status"] == "CANCELLED"
    notes = client.get("/api/notifications", headers=auth(client, HOD)).json()
    assert any(n["type"] == "LEAVE_CANCELLED" and n["ref_id"] == lid for n in notes)
    pending = client.get("/api/leaves?status=PENDING", headers=auth(client, HOD)).json()
    assert lid not in [x["id"] for x in pending]                                  # gone from the HOD queue
    assert apply(client, "canceller@college.edu", m, m + timedelta(days=1))       # the dates are free again


def test_cancel_rules(client):
    make_user(client, "owner1@college.edu")
    make_user(client, "other1@college.edu")
    m = monday(31)
    lid = apply(client, "owner1@college.edu", m, m)
    mine, theirs = auth(client, "owner1@college.edu", PW), auth(client, "other1@college.edu", PW)
    path = f"/api/leaves/{lid}/cancel"
    assert client.post(path, headers=theirs).status_code == 404                  # someone else's request
    assert client.post(path, headers=auth(client, HOD)).status_code == 403
    assert client.post(path, headers=auth(client, "s1@college.edu")).status_code == 403
    assert client.post(path).status_code == 401
    assert client.post("/api/leaves/99999/cancel", headers=mine).status_code == 404
    assert client.post(path, headers=mine).status_code == 200
    assert client.post(path, headers=mine).status_code == 409                     # already cancelled
    approved = apply(client, "owner1@college.edu", m + timedelta(days=7), m + timedelta(days=7))
    assert decide(client, approved, "approve").status_code == 200
    assert client.post(f"/api/leaves/{approved}/cancel", headers=mine).status_code == 409
    rejected = apply(client, "owner1@college.edu", m + timedelta(days=14), m + timedelta(days=14))
    assert decide(client, rejected, "reject").status_code == 200
    assert client.post(f"/api/leaves/{rejected}/cancel", headers=mine).status_code == 409


# ------------------------------------------------------------ search
def test_leave_search_and_date_filters(client):
    make_user(client, "searcher@college.edu", name="Zed Searchable")
    make_user(client, "bystander@college.edu", name="Bob Bystander")
    m = monday(32)
    a = apply(client, "searcher@college.edu", m, m + timedelta(days=2), reason="unique-reason-xyz")
    b = apply(client, "bystander@college.edu", m + timedelta(days=30), m + timedelta(days=31), reason="ordinary")
    h = auth(client, HOD)
    ids = lambda qs: {x["id"] for x in client.get(f"/api/leaves{qs}", headers=h).json()}
    assert ids("?q=Searchable") == {a}                                            # by faculty name
    assert ids("?q=unique-reason") == {a}                                         # by reason
    assert ids("?q=zzz-nothing") == set()
    assert a in ids(f"?date_from={m.isoformat()}&date_to={(m + timedelta(days=1)).isoformat()}")
    assert b not in ids(f"?date_from={m.isoformat()}&date_to={(m + timedelta(days=1)).isoformat()}")
    assert ids(f"?date_from={(m + timedelta(days=3)).isoformat()}&date_to={(m + timedelta(days=29)).isoformat()}") & {a, b} == set()
    assert ids(f"?date_from={(m + timedelta(days=2)).isoformat()}&date_to={(m + timedelta(days=2)).isoformat()}") & {a, b} == {a}   # overlap on the last day
    assert client.get(f"/api/leaves?date_from={m.isoformat()}&date_to={(m - timedelta(days=1)).isoformat()}", headers=h).status_code == 422
    # faculty search only inside their own leaves
    own = client.get("/api/leaves?q=unique-reason", headers=auth(client, "searcher@college.edu", PW)).json()
    assert [x["id"] for x in own] == [a]
    assert client.get("/api/leaves?q=Searchable", headers=auth(client, "bystander@college.edu", PW)).json() == []


def test_query_search(client):
    body = {"category": "Timetable", "description": "Why is the zebracrossing lecture moved to Friday?"}
    q = client.post("/api/queries", json=body, headers=auth(client, "s1@college.edu")).json()["id"]
    ids = lambda who, qs: {x["id"] for x in client.get(f"/api/queries{qs}", headers=auth(client, who)).json()}
    assert q in ids(HOD, "?q=zebracrossing")                      # text in the question
    assert q in ids(HOD, "?q=Student One")                        # student name
    assert q in ids("s1@college.edu", "?q=ZEBRACROSSING")         # case-insensitive, own query
    assert q in ids("a@college.edu", "?q=zebracrossing")          # faculty see unaddressed queries
    assert q not in ids("s2@college.edu", "?q=zebracrossing")     # another student never sees it
    assert ids(HOD, "?q=zzz-nothing-matches") == set()
    assert q in ids(HOD, "?q=zebracrossing&status=SUBMITTED")     # combines with the status filter


# ------------------------------------------------------------ reports
def test_summary_report_matches_the_lists(client):
    h = auth(client, HOD)
    s = client.get("/api/reports/summary", headers=h).json()
    assert set(s) == {"users", "leaves", "substitutions", "queries", "query_categories", "attention"}
    assert sum(s["users"].values()) == len(client.get("/api/users", headers=h).json())
    assert sum(s["leaves"].values()) == len(client.get("/api/leaves", headers=h).json())
    assert s["attention"]["pending_leaves"] == len(client.get("/api/leaves?status=PENDING", headers=h).json())
    assert s["attention"]["proposed_substitutions"] == len(client.get("/api/substitutions?status=PROPOSED", headers=h).json())
    assert s["attention"]["unassigned_substitutions"] == len(client.get("/api/substitutions?status=UNASSIGNED", headers=h).json())
    queries = client.get("/api/queries", headers=h).json()
    assert sum(s["queries"].values()) == len(queries)
    assert s["attention"]["open_queries"] == sum(q["status"] in ("SUBMITTED", "IN_PROGRESS") for q in queries)
    assert sum(s["query_categories"].values()) == len(queries)
    for who in ("a@college.edu", "s1@college.edu"):
        assert client.get("/api/reports/summary", headers=auth(client, who)).status_code == 403
    assert client.get("/api/reports/summary").status_code == 401


def test_faculty_workload_report(client):
    make_user(client, "absent1@college.edu", name="Absent Teacher")
    h = auth(client, HOD)
    subj = next(s["id"] for s in client.get("/api/subjects", headers=h).json() if s["code"] == "CS301")
    uid = lambda email: next(u["id"] for u in client.get("/api/users", headers=h).json() if u["email"] == email)
    client.post("/api/timetable", headers=h, json={"faculty_id": uid("absent1@college.edu"), "subject_id": subj,
                                                  "day_of_week": 1, "period": 5, "class_name": "SE-Z"})
    m = monday(33)
    lid = apply(client, "absent1@college.edu", m, m)
    assert decide(client, lid, "approve").json()["affected_lectures"] == 1
    sub = client.get(f"/api/substitutions?leave_id={lid}", headers=h).json()[0]
    assert client.patch(f"/api/substitutions/{sub['id']}", json={"action": "change", "substitute_id": uid("a@college.edu")},
                        headers=h).status_code == 200

    day = f"?date_from={m.isoformat()}&date_to={m.isoformat()}"
    rows = {r["name"]: r for r in client.get(f"/api/reports/faculty-workload{day}", headers=h).json()}
    t, a = rows["Absent Teacher"], rows["Faculty A"]
    assert (t["leaves_approved"], t["leave_days"], t["lectures_missed"], t["duties_covered"]) == (1, 1, 1, 0)
    assert a["duties_covered"] == 1 and sum(r["duties_covered"] for r in rows.values()) == 1
    assert t["owes_total"] >= 1 and a["owed_to_them"] >= 1                # payback record
    far = f"?date_from={(m + timedelta(days=100)).isoformat()}&date_to={(m + timedelta(days=101)).isoformat()}"
    empty = {r["name"]: r for r in client.get(f"/api/reports/faculty-workload{far}", headers=h).json()}["Absent Teacher"]
    assert (empty["leaves_approved"], empty["leave_days"], empty["lectures_missed"]) == (0, 0, 0)
    assert client.get(f"/api/reports/faculty-workload?date_from={m.isoformat()}&date_to={(m - timedelta(days=1)).isoformat()}", headers=h).status_code == 422
    assert client.get("/api/reports/faculty-workload", headers=auth(client, "a@college.edu")).status_code == 403
    # a leave that starts before the range is counted only for the days inside it
    lid2 = apply(client, "absent1@college.edu", m + timedelta(days=7), m + timedelta(days=11))
    decide(client, lid2, "approve")
    inside = f"?date_from={(m + timedelta(days=9)).isoformat()}&date_to={(m + timedelta(days=20)).isoformat()}"
    t2 = {r["name"]: r for r in client.get(f"/api/reports/faculty-workload{inside}", headers=h).json()}["Absent Teacher"]
    assert (t2["leaves_approved"], t2["leave_days"]) == (1, 3)           # days 9, 10, 11 only
