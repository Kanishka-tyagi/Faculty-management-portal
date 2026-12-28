from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import require_roles, get_current_user
from ..models import User, HOD, FACULTY

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("")
def list_users(db: Session = Depends(get_db), _=Depends(require_roles(HOD))):
    users = db.scalars(select(User).order_by(User.role, User.name)).all()
    return [{"id": u.id, "name": u.name, "email": u.email,
             "role": u.role, "department": u.department} for u in users]


@router.get("/faculty")
def list_faculty(db: Session = Depends(get_db), _=Depends(get_current_user)):
    """Names only (no emails): lets students address a query to a faculty member."""
    rows = db.scalars(select(User).where(User.role == FACULTY).order_by(User.name)).all()
    return [{"id": u.id, "name": u.name, "department": u.department} for u in rows]
