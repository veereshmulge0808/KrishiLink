"""Record who changed money, prices, people or rules."""
import uuid
from typing import Any

from fastapi.encoders import jsonable_encoder
from sqlalchemy.orm import Session

from app.models.platform import AuditLog
from app.models.user import User


def audit(db: Session, actor: User, action: str, entity: str, entity_id: uuid.UUID | None = None,
          before: Any = None, after: Any = None) -> None:
    """Add an audit row to the current transaction. The caller commits."""
    db.add(AuditLog(user_id=actor.id, action=action, entity=entity, entity_id=entity_id,
                    before=jsonable_encoder(before), after=jsonable_encoder(after)))
