"""Extra protection for the people who can open the admin and hub screens."""
import hashlib
import hmac
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.config import settings
from app.core.security import create_access_token, create_refresh_token
from app.models.enums import UserRole
from app.models.user import PasswordCredential, User

STAFF_ROLES = frozenset({UserRole.HUB_STAFF, UserRole.ADMIN, UserRole.SUPER_ADMIN})
MIN_STAFF_PASSWORD = 12


def weak_staff_password(password: str, phone: str) -> str | None:
    """What is wrong with this password, or None."""
    if len(password) < MIN_STAFF_PASSWORD:
        return f"Use at least {MIN_STAFF_PASSWORD} characters"
    if phone[-10:] in password:
        return "Do not use the phone number in the password"
    if len(set(password.lower())) < 6:
        return "Use more different characters"
    return None


def password_mark(db: Session, user: User) -> str | None:
    """Goes into staff tokens. It changes with the password, so a new password ends every open session."""
    credential = db.get(PasswordCredential, user.id)
    if credential is None:
        return None
    return hmac.new(settings.SECRET_KEY.encode(), credential.password_hash.encode(), hashlib.sha256).hexdigest()[:24]


def session_is_valid(db: Session, user: User, payload: dict) -> bool:
    return user.role not in STAFF_ROLES or payload.get("pw") == password_mark(db, user)


def issue_tokens(db: Session, user: User, session_end: int | None = None) -> tuple[str, str]:
    """
    Access and refresh token. A staff session ends STAFF_SESSION_HOURS after the login, however active it is:
    pass its end when renewing it.
    """
    if user.role not in STAFF_ROLES:
        return create_access_token(user.id, user.role), create_refresh_token(user.id, user.role)
    now = datetime.now(timezone.utc)
    end = session_end or int((now + timedelta(hours=settings.STAFF_SESSION_HOURS)).timestamp())
    mark = password_mark(db, user)
    access_end = min(end, int((now + timedelta(minutes=settings.STAFF_ACCESS_TOKEN_MINUTES)).timestamp()))
    return (create_access_token(user.id, user.role, {"pw": mark, "exp": access_end}),
            create_refresh_token(user.id, user.role, {"pw": mark, "exp": end}))
