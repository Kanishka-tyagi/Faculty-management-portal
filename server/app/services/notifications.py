from sqlalchemy import or_, select
from sqlalchemy.orm import Session
from ..models import Notification, SUPER_ADMIN, User


def notify(db: Session, user_id: int, type_: str, message: str, ref_id: int | None = None):
    db.add(Notification(user_id=user_id, type=type_, message=message, ref_id=ref_id))


def notify_role(db: Session, role: str, type_: str, message: str,
                ref_id: int | None = None, department: str | None = None):
    stmt = select(User.id).where(User.role == role)
    if department:
        stmt = select(User.id).where(
            or_(
                (User.role == role) & (User.department == department),
                User.role == SUPER_ADMIN,
            )
        )
    for uid in db.scalars(stmt):
        notify(db, uid, type_, message, ref_id)
