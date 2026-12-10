from uuid import UUID

from sqlalchemy.orm import Session

from app.models.user import User


def user_exists(db: Session, user_id: UUID) -> bool:
    return db.query(User.id).filter(User.id == user_id).first() is not None
