import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from .database import get_db
from .models import SUPER_ADMIN, User
from .security import decode_token

bearer = HTTPBearer(auto_error=False)


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Login required")
    try:
        data = decode_token(creds.credentials)
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")
    user = db.get(User, int(data["sub"]))
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User not found")
    return user


def require_roles(*roles: str):
    def checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Not allowed for your role")
        return user
    return checker


def is_super_admin(user: User) -> bool:
    return user.role == SUPER_ADMIN


def resolve_department(user: User, requested: str | None = None) -> str | None:
    """Resolve effective department scope for a query.
    - SUPER_ADMIN: may request any department or None (all departments).
    - All other roles: strictly locked to user.department; passing another department raises 403.
    """
    req = (requested or "").strip() or None
    if user.role == SUPER_ADMIN:
        return req
    if not user.department:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No department assigned to your account")
    if req and req.lower() != user.department.lower():
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            f"Access denied: you can only view records for the {user.department} department",
        )
    return user.department


def assert_same_department(user: User, target_dept: str | None, what: str = "record"):
    """Raise 403 if a non-Super-Admin tries to access another department's record."""
    if user.role == SUPER_ADMIN:
        return
    if not user.department or not target_dept or target_dept.strip().lower() != user.department.strip().lower():
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            f"Access denied: this {what} belongs to another department",
        )
