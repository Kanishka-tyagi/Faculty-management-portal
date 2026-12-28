"""Tests for classroom conflict detection, calendar, attendance, departments & faculty directory."""
from datetime import date, timedelta
from .conftest import login

HOD = "hod@college.edu"


def auth(client, email):
    return {"Authorization": f"Bearer {login(client, email).json()['token']}"}


def uid(client, email):
    return next(u["id"] for u in client.get("/api/users", headers=auth(client, HOD)).json()
                if u["email"] == email)


def test_classroom_double_booking_blocked(client):
    h = auth(client, HOD)
    subj = client.get("/api/subjects", headers=h).json()[0]["id"]
    a_id, b_id = uid(client, "a@college.edu"), uid(client, "b@college.edu")
    r1 = client.post("/api/timetable", headers=h, json={
        "faculty_id": a_id, "subject_id": subj, "day_of_week": 5, "period": 7,
        "class_name": "SE-A", "room": "Room-Test-101"})
    assert r1.status_code == 201
    slot_id = r1.json()["id"]
    # Different faculty, same day/period/room (case-insensitive) -> 409 conflict
    r2 = client.post("/api/timetable", headers=h, json={
        "faculty_id": b_id, "subject_id": subj, "day_of_week": 5, "period": 7,
        "class_name": "SE-B", "room": "room-test-101"})
    assert r2.status_code == 409 and "Room" in r2.json()["detail"]
    assert client.get("/api/timetable/conflicts", headers=h).json() == []
    assert client.delete(f"/api/timetable/{slot_id}", headers=h).status_code == 204


def test_academic_calendar_crud_and_permissions(client):
    h = auth(client, HOD)
    today = date.today()
    # Student & faculty cannot create
    payload = {
        "title": "Test Orientation",
        "event_type": "EVENT",
        "start_date": today.isoformat(),
        "end_date": (today + timedelta(days=1)).isoformat(),
        "description": "Welcome session",
    }
    assert client.post("/api/calendar", json=payload, headers=auth(client, "a@college.edu")).status_code == 403
    assert client.post("/api/calendar", json=payload, headers=auth(client, "s1@college.edu")).status_code == 403

    created = client.post("/api/calendar", json=payload, headers=h)
    assert created.status_code == 201
    ev_id = created.json()["id"]
    # All roles can read
    for who in (HOD, "a@college.edu", "s1@college.edu"):
        evs = client.get("/api/calendar?event_type=EVENT", headers=auth(client, who)).json()
        assert any(e["id"] == ev_id for e in evs)

    upd = client.patch(f"/api/calendar/{ev_id}", json={**payload, "title": "Updated Orientation"}, headers=h)
    assert upd.status_code == 200 and upd.json()["title"] == "Updated Orientation"
    assert client.delete(f"/api/calendar/{ev_id}", headers=h).status_code == 204


def test_attendance_and_directory_and_departments(client):
    h = auth(client, HOD)
    a_id = uid(client, "a@college.edu")
    today = date.today().isoformat()
    r = client.post("/api/attendance", headers=h, json={
        "faculty_id": a_id, "date": today, "status": "PRESENT", "note": "On time"})
    assert r.status_code == 201
    # Upsert same date
    r2 = client.post("/api/attendance", headers=h, json={
        "faculty_id": a_id, "date": today, "status": "ON_LEAVE"})
    assert r2.status_code == 201 and r2.json()["status"] == "ON_LEAVE"

    # Faculty sees only their own attendance
    assert client.get("/api/attendance", headers=auth(client, "s1@college.edu")).status_code == 403
    own = client.get("/api/attendance", headers=auth(client, "a@college.edu")).json()
    assert own and all(x["faculty_id"] == a_id for x in own)

    depts = client.get("/api/reports/departments", headers=h).json()
    assert any(d["department"] == "CSE" and d["faculty_count"] >= 3 for d in depts)

    directory = client.get("/api/reports/faculty-directory", headers=h).json()
    assert any(f["id"] == a_id and "weekly_hours" in f and "availability" in f for f in directory)

    activity = client.get("/api/reports/activity", headers=h).json()
    assert isinstance(activity, list)
