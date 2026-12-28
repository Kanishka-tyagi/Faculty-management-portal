from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, select
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import assert_same_department, get_current_user, require_roles, resolve_department
from ..models import User, HOD, FACULTY, STUDENT, SUPER_ADMIN
from ..schemas import UserCreate, PasswordReset
from ..security import hash_password

router = APIRouter(prefix="/api/users", tags=["users"])


def _user_row(u: User) -> dict:
    return {"id": u.id, "name": u.name, "email": u.email, "role": u.role,
            "department": u.department, "created_at": u.created_at}


@router.get("")
def list_users(search: str | None = None, role: str | None = None,
               department: str | None = None,
               db: Session = Depends(get_db),
               actor: User = Depends(require_roles(HOD, SUPER_ADMIN))):
    dept = resolve_department(actor, department)
    stmt = select(User).order_by(User.role, User.name)
    if dept:
        stmt = stmt.where(User.department == dept)
    if role:
        if role not in (STUDENT, FACULTY, HOD, SUPER_ADMIN):
            raise HTTPException(422, "Invalid role")
        stmt = stmt.where(User.role == role)
    if search and search.strip():
        like = f"%{search.strip()}%"
        stmt = stmt.where(or_(User.name.ilike(like), User.email.ilike(like)))
    return [_user_row(u) for u in db.scalars(stmt)]


@router.post("", status_code=201)
def create_user(body: UserCreate, db: Session = Depends(get_db),
                actor: User = Depends(require_roles(HOD, SUPER_ADMIN))):
    if db.scalar(select(User.id).where(User.email == body.email)):
        raise HTTPException(409, "A user with this email already exists")
    if actor.role == HOD:
        if body.role == SUPER_ADMIN:
            raise HTTPException(403, "Only Super Admin can create Super Admin accounts")
        dept = resolve_department(actor, body.department)
    else:
        dept = (body.department or "").strip() or None
    u = User(name=body.name, email=body.email, role=body.role,
             department=dept, password_hash=hash_password(body.password))
    db.add(u)
    db.commit()
    db.refresh(u)
    return _user_row(u)


@router.patch("/{user_id}/password")
def reset_password(user_id: int, body: PasswordReset, db: Session = Depends(get_db),
                   actor: User = Depends(require_roles(HOD, SUPER_ADMIN))):
    u = db.get(User, user_id)
    if u is None:
        raise HTTPException(404, "User not found")
    assert_same_department(actor, u.department, "user")
    if actor.role == HOD and u.role == SUPER_ADMIN:
        raise HTTPException(403, "Only Super Admin can reset Super Admin passwords")
    u.password_hash = hash_password(body.new_password)
    db.commit()
    return {"ok": True}


@router.get("/faculty")
def list_faculty(department: str | None = None, db: Session = Depends(get_db),
                 user: User = Depends(get_current_user)):
    """Scoped faculty list: strictly limited to caller's department except for Super Admin."""
    dept = resolve_department(user, department)
    stmt = select(User).where(User.role == FACULTY).order_by(User.name)
    if dept:
        stmt = stmt.where(User.department == dept)
    rows = db.scalars(stmt).all()
    return [{"id": u.id, "name": u.name, "department": u.department} for u in rows]
