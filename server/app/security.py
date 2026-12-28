import os
from datetime import datetime, timedelta, timezone
import bcrypt
import jwt

SECRET = os.getenv("JWT_SECRET", "dev-secret-change-me-use-a-32-char-or-longer-key")
ALGORITHM = "HS256"
TOKEN_HOURS = 8
BCRYPT_ROUNDS = int(os.getenv("BCRYPT_ROUNDS", "12"))


# bcrypt only uses the first 72 bytes of a password, and recent versions of the library
# raise ValueError for anything longer. Cutting to 72 bytes makes hashing and checking
# behave the same for long passwords, instead of crashing the login with an HTTP 500.
MAX_BCRYPT_BYTES = 72


def _to_bytes(password: str) -> bytes:
    return password.encode()[:MAX_BCRYPT_BYTES]


def hash_password(password: str) -> str:
    return bcrypt.hashpw(_to_bytes(password), bcrypt.gensalt(rounds=BCRYPT_ROUNDS)).decode()


def verify_password(password: str, hashed: str) -> bool:
    return bcrypt.checkpw(_to_bytes(password), hashed.encode())


def create_token(user_id: int, role: str) -> str:
    payload = {
        "sub": str(user_id),
        "role": role,
        "exp": datetime.now(timezone.utc) + timedelta(hours=TOKEN_HOURS),
    }
    return jwt.encode(payload, SECRET, algorithm=ALGORITHM)


def decode_token(token: str) -> dict:
    return jwt.decode(token, SECRET, algorithms=[ALGORITHM])
