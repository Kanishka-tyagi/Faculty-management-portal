"""Practical 11 and 12 - runs the Login Module test cases and prints the results.

    python practical_runner.py                 all tables (unit, integration, white box, functional, EP, BVA, regression)
    python practical_runner.py --before-fix    same, but with the ORIGINAL password code (reproduces the long-password defect)
    python practical_runner.py --markdown      the same tables in markdown

It uses a temporary database, so your portal.db is never touched.
"""
import argparse
import os
import sys
import tempfile
import textwrap
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

PASSWORD = "Password@123"
HOD, FAC, STU = "hod@college.edu", "a@college.edu", "s1@college.edu"

GROUPS = {   # group -> (title, columns as (header, key, width))
    "UT": ("Unit testing", [("Test ID", "id", 6), ("Function", "target", 27), ("Input", "input", 26), ("Expected output", "expected", 30), ("Actual output", "actual", 30), ("Status", "status", 6)]),
    "IT": ("Integration testing", [("Test ID", "id", 6), ("Components tested", "target", 22), ("Test scenario", "input", 24), ("Expected output", "expected", 30), ("Actual output", "actual", 30), ("Status", "status", 6)]),
    "WB": ("White box testing", [("Test ID", "id", 6), ("Branch tested", "target", 26), ("Input condition", "input", 24), ("Expected output", "expected", 30), ("Actual output", "actual", 30), ("Status", "status", 6)]),
    "FT": ("Functional testing", [("Test ID", "id", 6), ("Test scenario", "target", 22), ("Input", "input", 28), ("Expected output", "expected", 30), ("Actual output", "actual", 30), ("Status", "status", 6)]),
    "EP": ("Equivalence partitioning", [("Test ID", "id", 6), ("Partition", "target", 18), ("Input", "input", 36), ("Expected result", "expected", 22), ("Actual result", "actual", 22), ("Status", "status", 6)]),
    "BVA": ("Boundary value analysis", [("Test ID", "id", 6), ("Input", "input", 36), ("Expected output", "expected", 24), ("Actual output", "actual", 24), ("Status", "status", 6)]),
    "RT": ("Regression testing", [("Test ID", "id", 6), ("Existing functionality", "target", 28), ("Before modification", "before", 32), ("After modification", "after", 32), ("Status", "status", 6)]),
}


# ---------------------------------------------------------------- helpers
def _login(c, email, pw):
    return c.post("/api/auth/login", json={"email": email, "password": pw})


def _detail(r):
    try:
        d = r.json().get("detail")
    except Exception:
        return r.text.strip()[:40]
    if isinstance(d, list):
        return "validation error on: " + ", ".join(str(x["loc"][-1]) for x in d)
    return d


def _http(r):
    return f"HTTP {r.status_code}, {_detail(r)}"


def _login_result(r):
    if r.status_code == 200:
        return f"HTTP 200, token returned, role {r.json()['user']['role']}"
    return _http(r)


def _me_result(r):
    if r.status_code == 200:
        j = r.json()
        return f"HTTP 200, {j['name']}, role {j['role']}"
    return _http(r)


def _hdr(token):
    return {"Authorization": f"Bearer {token}"}


def _classify(r):
    return "Rejected (HTTP 422)" if r.status_code == 422 else f"Accepted (HTTP {r.status_code})"


def _email_of_length(n):
    if n <= 3:
        return "a@b"[:n] if n == 3 else "ab"[:n]
    return "u" * (n - 4) + "@b.c"


@contextmanager
def legacy_password_code():
    """The ORIGINAL hashing code (before the long-password fix), for the before/after comparison."""
    import bcrypt
    from app import security
    from app.routers import auth
    saved = (security.hash_password, security.verify_password, auth.verify_password)

    def hash_(p):
        return bcrypt.hashpw(p.encode(), bcrypt.gensalt(rounds=security.BCRYPT_ROUNDS)).decode()

    def verify(p, h):
        return bcrypt.checkpw(p.encode(), h.encode())

    security.hash_password, security.verify_password, auth.verify_password = hash_, verify, verify
    try:
        yield
    finally:
        security.hash_password, security.verify_password, auth.verify_password = saved


# ---------------------------------------------------------------- the test cases
def run_all():
    import jwt
    from fastapi import HTTPException
    from fastapi.testclient import TestClient
    from pydantic import ValidationError
    from app import deps, security
    from app.main import app
    from app.routers.auth import LoginIn

    c = TestClient(app, raise_server_exceptions=False)
    out = {k: [] for k in GROUPS}

    def add(group, id_, target, inp, expected, actual):
        out[group].append(dict(id=id_, target=target, input=inp, expected=expected, actual=actual,
                               status="Pass" if actual == expected else "Fail"))

    # ---- Unit testing (Practical 11)
    h = security.hash_password(PASSWORD)
    add("UT", "UT01", "hash_password()", PASSWORD,
        "60-character bcrypt hash starting $2b$, different from the password",
        f"{len(h)}-character bcrypt hash starting {h[:4]}, " + ("different from" if h != PASSWORD else "same as") + " the password")
    add("UT", "UT02", "verify_password()", "Correct password + its hash", "True", str(security.verify_password(PASSWORD, h)))
    add("UT", "UT03", "verify_password()", "Wrong password + the hash", "False", str(security.verify_password("wrong", h)))
    p = security.decode_token(security.create_token(7, "HOD"))
    add("UT", "UT04", "create_token() + decode_token()", "user id 7, role HOD", "sub=7, role=HOD", f"sub={p['sub']}, role={p['role']}")

    def raised(fn):
        try:
            fn()
            return "No error raised"
        except Exception as e:      # noqa
            return f"{type(e).__name__} raised"

    add("UT", "UT05", "decode_token()", "not.a.token", "DecodeError raised", raised(lambda: security.decode_token("not.a.token")))
    expired = jwt.encode({"sub": "7", "role": "HOD", "exp": datetime.now(timezone.utc) - timedelta(minutes=1)}, security.SECRET, algorithm="HS256")
    add("UT", "UT06", "decode_token()", "Token that expired 1 minute ago", "ExpiredSignatureError raised", raised(lambda: security.decode_token(expired)))
    forged = jwt.encode({"sub": "7", "role": "HOD"}, "some-other-secret-key-of-32-characters!!", algorithm="HS256")
    add("UT", "UT07", "decode_token()", "Token signed with another key", "InvalidSignatureError raised", raised(lambda: security.decode_token(forged)))
    try:
        LoginIn(email="", password="x")
        field = "no error"
    except ValidationError as e:
        field = f"ValidationError on field: {e.errors()[0]['loc'][0]}"
    add("UT", "UT08", "LoginIn (input validation)", "Empty email, password x", "ValidationError on field: email", field)
    checker = deps.require_roles("HOD")
    try:
        checker(SimpleNamespace(role="FACULTY"))
        res = "No error raised"
    except HTTPException as e:
        res = f"HTTPException {e.status_code} raised"
    add("UT", "UT09", "require_roles('HOD')", "User with role FACULTY", "HTTPException 403 raised", res)
    hod_user = SimpleNamespace(role="HOD")
    add("UT", "UT10", "require_roles('HOD')", "User with role HOD", "Returns the same user", "Returns the same user" if checker(hod_user) is hod_user else "Returns something else")

    # ---- Integration testing (Practical 11)
    add("IT", "IT01", "Login + Database + Token", "Valid credentials (HOD)", "HTTP 200, token returned, role HOD", _login_result(_login(c, HOD, PASSWORD)))
    add("IT", "IT02", "Login + Database", "Wrong password", "HTTP 401, Invalid email or password", _http(_login(c, HOD, "wrong")))
    add("IT", "IT03", "Login + Database", "Email not in the database", "HTTP 401, Invalid email or password", _http(_login(c, "nobody@college.edu", PASSWORD)))
    tok = _login(c, FAC, PASSWORD).json()["token"]
    add("IT", "IT04", "Login + Token check (/me)", "Token from a faculty login", "HTTP 200, Faculty A, role FACULTY", _me_result(c.get("/api/auth/me", headers=_hdr(tok))))
    stu = _login(c, STU, PASSWORD).json()["token"]
    add("IT", "IT05", "Login + Role check", "Student token on HOD-only data", "HTTP 403, Not allowed for your role", _http(c.get("/api/users", headers=_hdr(stu))))

    # ---- White box testing (Practical 11)
    add("WB", "WB01", "user is None  (True)", "Email not registered", "HTTP 401, Invalid email or password", _http(_login(c, "nobody@college.edu", PASSWORD)))
    add("WB", "WB02", "user found, password wrong", "Right email, wrong password", "HTTP 401, Invalid email or password", _http(_login(c, HOD, "wrong")))
    add("WB", "WB03", "both conditions False", "Right email, right password", "HTTP 200, token returned, role HOD", _login_result(_login(c, HOD, PASSWORD)))
    add("WB", "WB04", "creds is None", "No Authorization header", "HTTP 401, Login required", _http(c.get("/api/auth/me")))
    add("WB", "WB05", "decode_token() fails", "Token: not.a.token", "HTTP 401, Invalid or expired token", _http(c.get("/api/auth/me", headers=_hdr("not.a.token"))))
    add("WB", "WB06", "user is None after decode", "Valid token, user id 99999", "HTTP 401, User not found", _http(c.get("/api/auth/me", headers=_hdr(security.create_token(99999, "HOD")))))
    add("WB", "WB07", "all checks pass", "Valid token of an existing user", "HTTP 200, user returned", "HTTP 200, user returned" if c.get("/api/auth/me", headers=_hdr(tok)).status_code == 200 else "failed")

    # ---- Functional testing (Practical 12)
    add("FT", "FT01", "Valid login", "hod@college.edu + correct password", "HTTP 200, token returned, role HOD", _login_result(_login(c, HOD, PASSWORD)))
    add("FT", "FT02", "Invalid password", "Correct email, wrong password", "HTTP 401, Invalid email or password", _http(_login(c, HOD, "wrong")))
    add("FT", "FT03", "Empty username", "Blank email", "HTTP 422, validation error on: email", _http(_login(c, "", "x")))
    add("FT", "FT04", "Empty password", "Blank password", "HTTP 422, validation error on: password", _http(_login(c, HOD, "")))
    add("FT", "FT06", "Unknown username", "nobody@college.edu", "HTTP 401, Invalid email or password", _http(_login(c, "nobody@college.edu", PASSWORD)))
    add("FT", "FT07", "Email typed in capitals", "'  HOD@COLLEGE.EDU ' + password", "HTTP 200, token returned, role HOD", _login_result(_login(c, "  HOD@COLLEGE.EDU ", PASSWORD)))
    add("FT", "FT08", "Password is case sensitive", "password@123 (lower case)", "HTTP 401, Invalid email or password", _http(_login(c, HOD, "password@123")))
    add("FT", "FT09", "Page opened without login", "No token", "HTTP 401, Login required", _http(c.get("/api/auth/me")))
    good = _login(c, HOD, PASSWORD).json()["token"]
    tampered = good[:-2] + ("AA" if good[-2:] != "AA" else "BB")
    add("FT", "FT10", "Tampered token", "Valid token, last 2 chars changed", "HTTP 401, Invalid or expired token", _http(c.get("/api/auth/me", headers=_hdr(tampered))))

    # ---- Equivalence partitioning (Practical 12): accepted password length 1-128, email length 3-150
    add("EP", "EP01", "Invalid partition", "Password length 0 (empty)", "Rejected (HTTP 422)", _classify(_login(c, HOD, "")))
    add("EP", "EP02", "Valid partition", "Password length 12 (Password@123)", "Accepted (HTTP 200)", _classify(_login(c, HOD, PASSWORD)))
    add("EP", "EP03", "Invalid partition", "Password length 200", "Rejected (HTTP 422)", _classify(_login(c, HOD, "x" * 200)))
    add("EP", "EP04", "Invalid partition", "Email length 2", "Rejected (HTTP 422)", _classify(_login(c, _email_of_length(2), PASSWORD)))
    add("EP", "EP05", "Valid partition", f"Email length {len(HOD)} (hod@college.edu)", "Accepted (HTTP 200)", _classify(_login(c, HOD, PASSWORD)))
    add("EP", "EP06", "Invalid partition", "Email length 200", "Rejected (HTTP 422)", _classify(_login(c, _email_of_length(200), PASSWORD)))

    # ---- Boundary value analysis (Practical 12)
    n = 0
    for length, exp in ((0, "Rejected (HTTP 422)"), (1, "Accepted (HTTP 401)"), (2, "Accepted (HTTP 401)"), (72, "Accepted (HTTP 401)"),
                        (73, "Accepted (HTTP 401)"), (127, "Accepted (HTTP 401)"), (128, "Accepted (HTTP 401)"), (129, "Rejected (HTTP 422)")):
        n += 1
        add("BVA", f"BVA{n:02d}", "", f"Password length {length}", exp, _classify(_login(c, HOD, "x" * length)))
    for length, exp in ((2, "Rejected (HTTP 422)"), (3, "Accepted (HTTP 401)"), (150, "Accepted (HTTP 401)"), (151, "Rejected (HTTP 422)")):
        n += 1
        add("BVA", f"BVA{n:02d}", "", f"Email length {length}", exp, _classify(_login(c, _email_of_length(length), PASSWORD)))

    # ---- Regression testing (Practical 12): before / after the long-password fix
    def rt_checks():
        return [
            ("RT01", "Valid login", "HTTP 200, token returned, role HOD", lambda: _login_result(_login(c, HOD, PASSWORD))),
            ("RT02", "Invalid login (wrong password)", "HTTP 401, Invalid email or password", lambda: _http(_login(c, HOD, "wrong"))),
            ("RT03", "Protected page with a token", "HTTP 200, Faculty A, role FACULTY", lambda: _me_result(c.get("/api/auth/me", headers=_hdr(_login(c, FAC, PASSWORD).json()["token"])))),
            ("RT04", "Role restriction (student)", "HTTP 403, Not allowed for your role", lambda: _http(c.get("/api/users", headers=_hdr(_login(c, STU, PASSWORD).json()["token"])))),
            ("RT05", "Login with a 100-character password", "HTTP 401, Invalid email or password", lambda: _http(_login(c, HOD, "x" * 100))),
        ]
    with legacy_password_code():
        before = {i: fn() for i, _, _, fn in rt_checks()}
    for i, name, expected, fn in rt_checks():
        after = fn()
        b = "Working" if before[i] == expected else f"Defect: {before[i]}"
        a = "Working" if after == expected else f"Defect: {after}"
        out["RT"].append(dict(id=i, target=name, before=b, after=a, expected=expected, actual=after,
                              status="Pass" if after == expected else "Fail"))
    return out


# ---------------------------------------------------------------- printing
def _text_table(rows, cols):
    line = "+" + "+".join("-" * (w + 2) for _, _, w in cols) + "+"
    def fmt(cells):
        wrapped = [textwrap.wrap(str(v), w) or [""] for v, (_, _, w) in zip(cells, cols)]
        height = max(len(x) for x in wrapped)
        return "\n".join("| " + " | ".join((wrapped[i][r] if r < len(wrapped[i]) else "").ljust(cols[i][2]) for i in range(len(cols))) + " |" for r in range(height))
    lines = [line, fmt([h for h, _, _ in cols]), line]
    for row in rows:
        lines += [fmt([row.get(k, "") for _, k, _ in cols]), line]
    return "\n".join(lines)


def _markdown_table(rows, cols):
    keep = [(h, k) for h, k, _ in cols]
    out = ["| " + " | ".join(h for h, _ in keep) + " |", "|" + "---|" * len(keep)]
    for row in rows:
        out.append("| " + " | ".join(str(row.get(k, "")).replace("|", "/") for _, k in keep) + " |")
    return "\n".join(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--before-fix", action="store_true", help="use the original password code (reproduces the defect)")
    ap.add_argument("--markdown", action="store_true")
    args = ap.parse_args()

    path = os.path.join(tempfile.gettempdir(), "practical_run.db")
    if os.path.exists(path):
        os.remove(path)
    os.environ["DATABASE_URL"] = f"sqlite:///{path}"
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from app import seed
    seed.main()

    if args.before_fix:
        with legacy_password_code():
            results = run_all()
        print("*** Run with the ORIGINAL password code (before the long-password fix) ***\n")
    else:
        results = run_all()

    total = failed = 0
    for key, (title, cols) in GROUPS.items():
        rows = results[key]
        total += len(rows)
        failed += sum(r["status"] != "Pass" for r in rows)
        print(f"\n{title}\n" if not args.markdown else f"\n### {title}\n")
        print(_markdown_table(rows, cols) if args.markdown else _text_table(rows, cols))
    print(f"\nSummary: {total} cases run, {total - failed} passed, {failed} failed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
