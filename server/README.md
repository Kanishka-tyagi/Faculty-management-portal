# Server (FastAPI)

    python -m venv venv
    venv\Scripts\activate          # Git Bash: source venv/Scripts/activate
    pip install -r requirements.txt
    python -m app.seed
    uvicorn app.main:app --reload

API docs: http://localhost:8000/docs
Tests:    pytest
Logins (password Password@123): hod@college.edu, a@college.edu, b@college.edu,
c@college.edu, s1@college.edu, s2@college.edu

## Admin features
- HOD > Users: create users, reset passwords, search by name or email, filter by role
- Everyone: "Change password" button in the header
- Faculty: Cancel a pending leave request
- HOD: search leaves by faculty, reason and dates; Reports tab (needs attention, overview, faculty workload); CSV downloads
New passwords need 8+ characters with a letter and a number.
