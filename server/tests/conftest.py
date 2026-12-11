import os, tempfile
_tmp = os.path.join(tempfile.gettempdir(), "portal_test.db")
if os.path.exists(_tmp):
    os.remove(_tmp)
os.environ["BCRYPT_ROUNDS"] = "4"   # fast hashing in tests only
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}"

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import seed


@pytest.fixture(scope="session")
def client():
    seed.main()
    return TestClient(app)


def login(client, email, password="Password@123"):
    return client.post("/api/auth/login", json={"email": email, "password": password})
