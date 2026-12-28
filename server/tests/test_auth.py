from .conftest import login


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok", "db": "up"}


def test_login_ok_returns_token_and_role(client):
    r = login(client, "hod@college.edu")
    assert r.status_code == 200
    assert r.json()["user"]["role"] == "HOD" and r.json()["token"]


def test_login_wrong_password_401(client):
    assert login(client, "hod@college.edu", "wrong").status_code == 401


def test_login_unknown_user_401(client):
    assert login(client, "nobody@college.edu").status_code == 401


def test_login_incomplete_422(client):
    assert client.post("/api/auth/login", json={"email": "a@college.edu"}).status_code == 422
    assert client.post("/api/auth/login", json={"email": "", "password": ""}).status_code == 422


def test_me_requires_token(client):
    assert client.get("/api/auth/me").status_code == 401


def test_me_with_token(client):
    token = login(client, "a@college.edu").json()["token"]
    r = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200 and r.json()["role"] == "FACULTY"


def test_role_restriction_403_for_student(client):
    token = login(client, "s1@college.edu").json()["token"]
    r = client.get("/api/users", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 403


def test_hod_can_list_users(client):
    token = login(client, "hod@college.edu").json()["token"]
    r = client.get("/api/users", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200 and len(r.json()) == 6
