"""Load and stress test for the login endpoint (Practical 12).

Start the server first (in another terminal):   python -m uvicorn app.main:app
Then run, for example:

    python load_login.py 1 10 25 50           load test  (expected workload: up to 50 concurrent users)
    python load_login.py 75 100 200           stress test (beyond the expected workload)

Each level sends that many login requests at the same moment, 3 times, and averages the results.
Only run this against your own local server.
"""
import json
import statistics
import sys
import threading
import time
import urllib.error
import urllib.request

URL = "http://127.0.0.1:8000/api/auth/login"
BODY = json.dumps({"email": "hod@college.edu", "password": "Password@123"}).encode()
ROUNDS = 3


def one_request(results, start_gate):
    start_gate.wait()                                   # all users fire together
    t0 = time.perf_counter()
    ok = False
    try:
        req = urllib.request.Request(URL, data=BODY, headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=120) as resp:
            resp.read()
            ok = resp.status == 200
    except (urllib.error.URLError, OSError, ValueError):
        ok = False
    results.append((time.perf_counter() - t0, ok))


def run_level(users):
    results, gate = [], threading.Barrier(users)
    threads = [threading.Thread(target=one_request, args=(results, gate)) for _ in range(users)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return results


def observe(avg, success):
    if success < 100:
        return "Some requests failed"
    if avg < 1:
        return "Normal"
    if avg < 2:
        return "Slightly slow"
    return "Slow response"


def main():
    levels = [int(a) for a in sys.argv[1:]] or [1, 10, 25, 50]
    print(f"Target: {URL}  |  {ROUNDS} rounds per level\n")
    print(f"{'Concurrent users':<17}{'Avg response (s)':<18}{'Max (s)':<10}{'Successful (%)':<16}Observation")
    for users in levels:
        times, ok, total = [], 0, 0
        for _ in range(ROUNDS):
            for seconds, good in run_level(users):
                times.append(seconds)
                ok += good
                total += 1
            time.sleep(1)
        avg, success = statistics.mean(times), 100 * ok / total
        print(f"{users:<17}{avg:<18.2f}{max(times):<10.2f}{success:<16.0f}{observe(avg, success)}")


if __name__ == "__main__":
    main()
