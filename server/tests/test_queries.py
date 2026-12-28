from .conftest import login

HOD = "hod@college.edu"
S1, S2 = "s1@college.edu", "s2@college.edu"
A, B = "a@college.edu", "b@college.edu"


def auth(client, email):
    return {"Authorization": f"Bearer {login(client, email).json()['token']}"}


def uid(client, email):
    return next(u["id"] for u in client.get("/api/users", headers=auth(client, HOD)).json()
                if u["email"] == email)


def submit(client, student=S1, **kw):
    body = {"category": "Academic", "description": "Could you explain the grading scheme for unit 2?", **kw}
    return client.post("/api/queries", json=body, headers=auth(client, student))


def qid(client, student=S1, to=None):
    kw = {"faculty_id": uid(client, to)} if to else {}
    r = submit(client, student, **kw)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def respond(client, who, q, text="Here is the answer to your question."):
    return client.post(f"/api/queries/{q}/responses", json={"message": text}, headers=auth(client, who))


def act(client, who, q, **body):
    return client.patch(f"/api/queries/{q}", json=body, headers=auth(client, who))


def get(client, who, q):
    return client.get(f"/api/queries/{q}", headers=auth(client, who))


def notes(client, who, type_, ref):
    rows = client.get("/api/notifications", headers=auth(client, who)).json()
    return [n for n in rows if n["type"] == type_ and n["ref_id"] == ref]


# ---------- submitting (REQ-12, REQ-15) ----------
def test_student_submits_addressed_query(client):
    subj = client.get("/api/subjects", headers=auth(client, S1)).json()[0]["id"]
    r = submit(client, faculty_id=uid(client, A), subject_id=subj)
    assert r.status_code == 201
    j = r.json()
    assert j["status"] == "SUBMITTED" and j["student_name"] == "Student One"
    assert j["faculty_name"] == "Faculty A" and j["response_count"] == 0 and j["subject_name"]
    assert len(notes(client, A, "QUERY_NEW", j["id"])) == 1
    assert notes(client, HOD, "QUERY_NEW", j["id"]) == []          # only the addressed faculty


def test_unaddressed_query_notifies_hod(client):
    q = qid(client)
    assert len(notes(client, HOD, "QUERY_NEW", q)) == 1
    assert notes(client, A, "QUERY_NEW", q) == []


def test_validation(client):
    ok = {"category": "Academic", "description": "A perfectly fine question about the syllabus."}
    h = auth(client, S1)
    post = lambda **kw: client.post("/api/queries", json={**ok, **kw}, headers=h).status_code
    assert client.post("/api/queries", json={"description": ok["description"]}, headers=h).status_code == 422
    assert client.post("/api/queries", json={"category": "Academic"}, headers=h).status_code == 422
    assert post(category="Gossip") == 422
    assert post(description="too short") == 422
    assert post(description="            ") == 422
    assert post(description="x" * 1001) == 422
    assert post(faculty_id=uid(client, S2)) == 422        # a student is not a faculty member
    assert post(faculty_id=uid(client, HOD)) == 422
    assert post(faculty_id=99999) == 422
    assert post(subject_id=99999) == 422
    assert post() == 201


def test_only_students_can_submit(client):
    body = {"category": "Academic", "description": "A perfectly fine question about the syllabus."}
    assert client.post("/api/queries", json=body, headers=auth(client, A)).status_code == 403
    assert client.post("/api/queries", json=body, headers=auth(client, HOD)).status_code == 403
    assert client.post("/api/queries", json=body).status_code == 401


def test_categories_and_faculty_directory(client):
    assert "Academic" in client.get("/api/queries/categories", headers=auth(client, S1)).json()
    assert client.get("/api/queries/categories").status_code == 401
    people = client.get("/api/users/faculty", headers=auth(client, S1)).json()
    assert {p["name"] for p in people} >= {"Faculty A", "Faculty B", "Faculty C"}
    assert all("email" not in p for p in people)


# ---------- who can see what (REQ-13, REQ-14) ----------
def test_visibility_rules(client):
    q_a = qid(client, S1, to=A)
    q_b = qid(client, S2, to=B)
    q_open = qid(client, S1)
    ids = lambda who, qs="": {q["id"] for q in client.get(f"/api/queries{qs}", headers=auth(client, who)).json()}

    assert {q_a, q_open} <= ids(S1) and q_b not in ids(S1)               # students: own only
    assert q_b in ids(S2) and q_a not in ids(S2)
    assert {q_a, q_open} <= ids(A) and q_b not in ids(A)                 # faculty: theirs + unaddressed
    assert {q_b, q_open} <= ids(B) and q_a not in ids(B)
    assert {q_a, q_b, q_open} <= ids(HOD)                                # HOD: all

    assert get(client, S2, q_a).status_code == 404                       # no peeking
    assert get(client, A, q_b).status_code == 404
    assert get(client, B, q_a).status_code == 404
    assert all(get(client, HOD, x).status_code == 200 for x in (q_a, q_b, q_open))
    assert get(client, S1, 99999).status_code == 404

    assert q_a in ids(A, "?status=SUBMITTED")
    assert client.get("/api/queries?status=BOGUS", headers=auth(client, A)).status_code == 422
    assert client.get("/api/queries").status_code == 401


# ---------- responding (REQ-13, REQ-17) ----------
def test_faculty_response_notifies_student_and_shows_history(client):
    q = qid(client, S1, to=A)
    r = respond(client, A, q)
    assert r.status_code == 201
    j = r.json()
    assert j["status"] == "RESPONDED" and j["response_count"] == 1
    assert j["responses"][0]["responder_name"] == "Faculty A" and j["responses"][0]["responder_role"] == "FACULTY"
    assert len(notes(client, S1, "QUERY_RESPONSE", q)) == 1              # REQ-17
    assert get(client, S1, q).json()["responses"][0]["message"].startswith("Here is the answer")
    assert respond(client, S2, q).status_code == 404                     # another student
    assert respond(client, B, q).status_code == 404                      # another faculty
    assert respond(client, A, q, "x").status_code == 422                 # too short


def test_student_cannot_reply_before_staff(client):
    q = qid(client, S1, to=A)
    assert respond(client, S1, q).status_code == 409


def test_first_faculty_to_reply_takes_unaddressed_query(client):
    q = qid(client)
    assert get(client, A, q).status_code == 200                          # open to every faculty
    assert respond(client, B, q).json()["faculty_id"] == uid(client, B)
    assert get(client, A, q).status_code == 404                          # now belongs to B


def test_hod_can_reply_without_taking_it(client):
    q = qid(client)
    j = respond(client, HOD, q).json()
    assert j["status"] == "RESPONDED" and j["faculty_id"] is None
    assert respond(client, S1, q).status_code == 201                     # student follow-up
    assert len(notes(client, HOD, "QUERY_FOLLOWUP", q)) == 1             # unaddressed -> HOD


# ---------- follow-ups, closing, withdrawing ----------
def test_followup_cycle(client):
    q = qid(client, S1, to=A)
    respond(client, A, q, "First answer from faculty")
    r = respond(client, S1, q, "I still do not understand part 2")
    assert r.status_code == 201 and r.json()["status"] == "IN_PROGRESS"
    assert len(notes(client, A, "QUERY_FOLLOWUP", q)) == 1
    assert respond(client, S1, q, "Another message right away").status_code == 409   # wait for a reply
    j = respond(client, A, q, "Second answer from faculty").json()
    assert j["status"] == "RESPONDED"
    assert [x["responder_role"] for x in j["responses"]] == ["FACULTY", "STUDENT", "FACULTY"]


def test_close_rules(client):
    q = qid(client, S1, to=A)
    assert act(client, S1, q, action="close").status_code == 409         # nothing answered yet
    respond(client, A, q)
    j = act(client, S1, q, action="close").json()
    assert j["status"] == "CLOSED"
    assert respond(client, A, q).status_code == 409                      # staff cannot reply to closed
    assert respond(client, S1, q, "Actually I have one more doubt").json()["status"] == "IN_PROGRESS"  # reopens


def test_staff_can_close_and_student_is_told(client):
    q = qid(client, S1, to=A)
    respond(client, A, q)
    assert act(client, A, q, action="close").json()["status"] == "CLOSED"
    assert len(notes(client, S1, "QUERY_STATUS", q)) == 1


def test_withdraw_rules(client):
    q = qid(client, S1, to=A)
    assert act(client, S2, q, action="withdraw").status_code == 404      # not their query
    assert act(client, A, q, action="withdraw").status_code == 403       # only the student
    assert act(client, S1, q, action="withdraw").json()["status"] == "WITHDRAWN"
    assert act(client, S1, q, action="withdraw").status_code == 409
    assert respond(client, A, q).status_code == 409                      # nobody can answer it now
    assert respond(client, S1, q).status_code == 409

    answered = qid(client, S1, to=A)
    respond(client, A, answered)
    assert act(client, S1, answered, action="withdraw").status_code == 409


def test_acknowledge_query(client):
    q = qid(client, S1, to=A)
    assert act(client, S1, q, action="start").status_code == 403         # students cannot
    j = act(client, A, q, action="start").json()
    assert j["status"] == "IN_PROGRESS"
    assert len(notes(client, S1, "QUERY_STATUS", q)) == 1
    assert act(client, A, q, action="start").status_code == 409

    open_q = qid(client)
    assert act(client, B, open_q, action="start").json()["faculty_id"] == uid(client, B)


def test_hod_assigns_query(client):
    q = qid(client)
    j = act(client, HOD, q, action="assign", faculty_id=uid(client, B)).json()
    assert j["faculty_id"] == uid(client, B) and j["faculty_name"] == "Faculty B"
    assert len(notes(client, B, "QUERY_ASSIGNED", q)) == 1
    assert act(client, HOD, q, action="assign", faculty_id=uid(client, S1)).status_code == 422
    assert act(client, HOD, q, action="assign").status_code == 422
    assert act(client, B, q, action="assign", faculty_id=uid(client, A)).status_code == 403
    respond(client, B, q)
    act(client, S1, q, action="close")
    assert act(client, HOD, q, action="assign", faculty_id=uid(client, A)).status_code == 409
