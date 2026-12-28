# Server (FastAPI)
Password@123
    python -m venv venv
    venv\Scripts\activate          # Git Bash: source venv/Scripts/activate
    pip install -r requirements.txt
    python -m app.seed
    uvicorn app.main:app --reload

API docs: http://localhost:8000/docs
Tests:    pytest
Logins (password ): hod@college.edu, a@college.edu, b@college.edu,
c@college.edu, s1@college.edu, s2@college.edu
