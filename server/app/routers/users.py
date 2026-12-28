from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, select
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import require_roles, get_current_user
from ..models import User, HOD, FACULTY, STUDENT
from ..schemas import UserCreate, PasswordReset
from ..security import hash_password

router = APIRouter(prefix="/api/users", tags=["users"])


def _user_row(u: User) -> dict:
    return {"id": u.id, "name": u.name, "email": u.email, "role": u.role,
            "department": u.department, "created_at": u.created_at}


@router.get("")
def list_users(search: str | None = None, role: str | None = None,
               db: Session = Depends(get_db), _=Depends(require_roles(HOD))):
    stmt = select(User).order_by(User.role, User.name)
    if role:
        if role not in (STUDENT, FACULTY, HOD):
            raise HTTPException(422, "Invalid role")
        stmt = stmt.where(User.role == role)
    if search and search.strip():
        like = f"%{search.strip()}%"
        stmt = stmt.where(or_(User.name.ilike(like), User.email.ilike(like)))
    return [_user_row(u) for u in db.scalars(stmt)]


@router.post("", status_code=201)
def create_user(body: UserCreate, db: Session = Depends(get_db), _=Depends(require_roles(HOD))):
    if db.scalar(select(User.id).where(User.email == body.email)):
        raise HTTPException(409, "A user with this email already exists")
    u = User(name=body.name, email=body.email, role=body.role,
             department=body.department or None, password_hash=hash_password(body.password))
    db.add(u)
    db.commit()
    db.refresh(u)
    return _user_row(u)


@router.patch("/{user_id}/password")
def reset_password(user_id: int, body: PasswordReset, db: Session = Depends(get_db),
                   _=Depends(require_roles(HOD))):
    u = db.get(User, user_id)
    if u is None:
        raise HTTPException(404, "User not found")
    u.password_hash = hash_password(body.new_password)
    db.commit()
    return {"ok": True}


@router.get("/faculty")
def list_faculty(db: Session = Depends(get_db), _=Depends(get_current_user)):
    """Names only (no emails): lets students address a query to a faculty member."""
    rows = db.scalars(select(User).where(User.role == FACULTY).order_by(User.name)).all()
    return [{"id": u.id, "name": u.name, "department": u.department} for u in rows]
