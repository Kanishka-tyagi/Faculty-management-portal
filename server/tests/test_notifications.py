from datetime import date, timedelta
from .conftest import login

HOD = "hod@college.edu"
S1, A, B = "s1@college.edu", "a@college.edu", "b@college.edu"


def auth(client, email):
    return {"Authorization": f"Bearer {login(client, email).json()['token']}"}


def count(client, who):
    return client.get("/api/notifications/unread-count", headers=auth(client, who)).json()["count"]


def listing(client, who, qs=""):
    return client.get(f"/api/notifications{qs}", headers=auth(client, who)).json()


def ask_a(client):
    fid = next(u["id"] for u in client.get("/api/users/faculty", headers=auth(client, S1)).json()
               if u["name"] == "Faculty A")
    r = client.post("/api/queries", json={"category": "Other", "faculty_id": fid,
                    "description": "A question that needs an answer, please."}, headers=auth(client, S1))
    return r.json()["id"]


def monday(n):
    t = date.today()
    return t + timedelta(days=((7 - t.weekday()) % 7 or 7) + 7 * (30 + 2 * n))


def test_unread_count_list_and_mark_read(client):
    before = count(client, A)
    q = ask_a(client)
    assert count(client, A) == before + 1                                # REQ-18: users can view them
    top = listing(client, A)[0]                                          # newest first
    assert top["type"] == "QUERY_NEW" and top["ref_id"] == q and top["is_read"] is False

    assert client.patch(f"/api/notifications/{top['id']}/read", headers=auth(client, B)).status_code == 404
    assert count(client, A) == before + 1                                # B could not touch A's
    r = client.patch(f"/api/notifications/{top['id']}/read", headers=auth(client, A))
    assert r.status_code == 200 and r.json()["is_read"] is True
    assert count(client, A) == before
    assert client.patch("/api/notifications/99999/read", headers=auth(client, A)).status_code == 404


def test_read_all_and_unread_filter(client):
    ask_a(client); ask_a(client)
    assert count(client, A) >= 2
    assert all(n["is_read"] is False for n in listing(client, A, "?unread=true"))
    assert client.post("/api/notifications/read-all", headers=auth(client, A)).status_code == 200
    assert count(client, A) == 0 and listing(client, A, "?unread=true") == []
    assert len(listing(client, A)) >= 2                                  # still in the history


def test_each_user_only_sees_their_own(client):
    ask_a(client)
    a_ids = {n["id"] for n in listing(client, A)}
    for who in (B, S1, HOD):
        assert a_ids.isdisjoint({n["id"] for n in listing(client, who)})


def test_limit_validation(client):
    assert client.get("/api/notifications?limit=0", headers=auth(client, A)).status_code == 422
    assert len(listing(client, A, "?limit=1")) <= 1


def test_requires_login(client):
    for path in ("/api/notifications", "/api/notifications/unread-count"):
        assert client.get(path).status_code == 401
    assert client.post("/api/notifications/read-all").status_code == 401
    assert client.patch("/api/notifications/1/read").status_code == 401


def test_faculty_sees_leave_decision_and_duties(client):
    """REQ-16: faculty are notified of leave decisions and substitution assignments."""
    m = monday(25)
    h = auth(client, HOD)
    lid = client.post("/api/leaves", json={"start_date": m.isoformat(), "end_date": m.isoformat(),
                      "reason": "Personal work"}, headers=auth(client, A)).json()["id"]
    client.patch(f"/api/leaves/{lid}", json={"action": "approve"}, headers=h)
    decision = [n for n in listing(client, A) if n["type"] == "LEAVE_DECISION" and n["ref_id"] == lid]
    assert len(decision) == 1 and "approved" in decision[0]["message"]

    sub = client.get(f"/api/substitutions?leave_id={lid}", headers=h).json()[0]
    client.patch(f"/api/substitutions/{sub['id']}", json={"action": "confirm"}, headers=h)
    who = {"Faculty B": B, "Faculty C": "c@college.edu"}[sub["substitute_name"]]
    assigned = [n for n in listing(client, who) if n["type"] == "SUBSTITUTION_ASSIGNED" and n["ref_id"] == sub["id"]]
    assert len(assigned) == 1
