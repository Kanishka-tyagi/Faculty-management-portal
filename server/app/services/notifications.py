from sqlalchemy import select
from sqlalchemy.orm import Session
from ..models import Notification, User


def notify(db: Session, user_id: int, type_: str, message: str, ref_id: int | None = None):
    db.add(Notification(user_id=user_id, type=type_, message=message, ref_id=ref_id))


def notify_role(db: Session, role: str, type_: str, message: str, ref_id: int | None = None):
    for uid in db.scalars(select(User.id).where(User.role == role)):
        notify(db, uid, type_, message, ref_id)
