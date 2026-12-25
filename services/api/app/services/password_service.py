import hashlib
import hmac
import secrets
import time
from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import KrishiLinkException
from app.core.staff import STAFF_ROLES, weak_staff_password
from app.models.base import utc_now
from app.models.enums import UserRole
from app.models.platform import AuditLog
from app.models.user import Buyer, Farmer, PasswordCredential, User
from app.schemas.auth import PasswordLogin, PasswordRegistration
from app.services.settings_service import get_setting


def derive_password(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(
        password.encode("utf-8"), salt=salt, n=2**15, r=8, p=3, maxmem=64 * 1024**2,
    )


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    return f"{salt.hex()}:{derive_password(password, salt).hex()}"


def password_matches(password: str, stored: str | None) -> bool:
    """Takes the same time when there is no such account."""
    salt, expected = stored.split(":") if stored else ("00" * 16, "00" * 64)
    same = hmac.compare_digest(derive_password(password, bytes.fromhex(salt)), bytes.fromhex(expected))
    return same and stored is not None


# Failed logins per phone number, in this process. Use a shared store when running several workers.
_MAX_FAILURES, _FAILURE_WINDOW_S = 8, 900
# Staff get fewer tries. Theirs are counted in the audit log, so a restart does not reset them.
MAX_STAFF_FAILURES = 5
STAFF_LOGIN, STAFF_LOGIN_FAILED, STAFF_PASSWORD = "staff.login", "staff.login_failed", "staff.password"
_LOCKED = "Too many failed logins. Try again in 15 minutes"
_failures: dict[str, list[float]] = {}


def _recent_failures(phone: str) -> list[float]:
    recent = [at for at in _failures.get(phone, []) if time.monotonic() - at < _FAILURE_WINDOW_S]
    if recent:
        _failures[phone] = recent
    else:
        _failures.pop(phone, None)
    return recent


def _log_staff(db: Session, user: User, action: str, ip: str | None) -> None:
    """Kept even when the request itself is refused."""
    db.add(AuditLog(user_id=user.id, action=action, entity="user", entity_id=user.id, ip=ip))
    db.commit()


def _staff_failures(db: Session, user: User) -> int:
    """Wrong passwords in the last 15 minutes, since the last good login or new password."""
    rows = db.query(AuditLog.id).filter(AuditLog.entity == "user", AuditLog.entity_id == user.id,
                                        AuditLog.created_at >= utc_now() - timedelta(seconds=_FAILURE_WINDOW_S))
    good = rows.filter(AuditLog.action.in_([STAFF_LOGIN, STAFF_PASSWORD])).order_by(AuditLog.id.desc()).limit(1).scalar() or 0
    return rows.filter(AuditLog.action == STAFF_LOGIN_FAILED, AuditLog.id > good).count()


def login_with_password(db: Session, data: PasswordLogin, ip: str | None = None) -> tuple[User, str | None]:
    if len(_recent_failures(data.phone)) >= _MAX_FAILURES:
        raise HTTPException(status_code=429, detail=_LOCKED)
    user = db.query(User).filter_by(phone=data.phone).first()
    staff = user is not None and user.role in STAFF_ROLES
    if staff and _staff_failures(db, user) >= MAX_STAFF_FAILURES:
        raise HTTPException(status_code=429, detail=_LOCKED)
    credential = db.get(PasswordCredential, user.id) if user else None
    valid = password_matches(data.password.get_secret_value(), credential.password_hash if credential else None)
    if not valid or not user.is_active:
        _failures.setdefault(data.phone, []).append(time.monotonic())
        if staff:
            _log_staff(db, user, STAFF_LOGIN_FAILED, ip)
        raise HTTPException(status_code=401, detail="Invalid phone number or password")
    _failures.pop(data.phone, None)
    if staff:
        _log_staff(db, user, STAFF_LOGIN, ip)
    return user, credential.contact_email


def set_password(db: Session, user: User, password: str) -> None:
    """The caller commits. For staff this ends every open session."""
    problem = weak_staff_password(password, user.phone) if user.role in STAFF_ROLES else None
    if problem:
        raise KrishiLinkException(status_code=422, code="WEAK_PASSWORD", message=problem)
    credential = db.get(PasswordCredential, user.id)
    if credential is None:
        db.add(PasswordCredential(user_id=user.id, password_hash=hash_password(password)))
    else:
        credential.password_hash = hash_password(password)
    if user.role in STAFF_ROLES:
        db.add(AuditLog(user_id=user.id, action=STAFF_PASSWORD, entity="user", entity_id=user.id))


def change_password(db: Session, user: User, current: str, new: str, ip: str | None = None) -> str | None:
    """Returns the contact email for the new session."""
    staff = user.role in STAFF_ROLES
    if (_staff_failures(db, user) >= MAX_STAFF_FAILURES) if staff else (len(_recent_failures(user.phone)) >= _MAX_FAILURES):
        raise KrishiLinkException(status_code=429, code="LOCKED", message=_LOCKED)
    credential = db.get(PasswordCredential, user.id)
    if not password_matches(current, credential.password_hash if credential else None):
        if staff:
            _log_staff(db, user, STAFF_LOGIN_FAILED, ip)
        else:
            _failures.setdefault(user.phone, []).append(time.monotonic())
        raise KrishiLinkException(status_code=422, code="WRONG_PASSWORD", message="The current password is wrong")
    if new == current:
        raise KrishiLinkException(status_code=422, code="SAME_PASSWORD", message="Choose a password you have not used here")
    set_password(db, user, new)
    db.commit()
    return credential.contact_email


def register_password_account(db: Session, data: PasswordRegistration) -> tuple[User, str | None]:
    if data.role not in (UserRole.BUYER, UserRole.FARMER):
        raise HTTPException(status_code=403, detail="This role requires an administrator-created account")
    if db.query(User.id).filter_by(phone=data.phone).first():
        raise HTTPException(status_code=409, detail="This phone number already has an account")
    user = User(phone=data.phone, name=data.name.strip(), role=data.role,
                language="kn" if data.role == UserRole.FARMER else "en")
    db.add(user)
    try:
        db.flush()
        db.add(PasswordCredential(user_id=user.id, password_hash=hash_password(data.password.get_secret_value()), contact_email=data.email))
        if data.role == UserRole.BUYER:
            db.add(Buyer(user_id=user.id, business_name=data.business_name or user.name,
                         business_type=data.business_type, address=data.address))
        else:
            db.add(Farmer(user_id=user.id, village=data.village, taluk=data.taluk, land_acres=data.land_acres,
                          default_min_kg=data.min_threshold_kg or get_setting(db, "default_farmer_threshold_kg")))
        db.commit()
    except IntegrityError:
        db.rollback()
        if db.query(User.id).filter_by(phone=data.phone).first():
            raise HTTPException(status_code=409, detail="This phone number already has an account")
        raise
    return user, data.email
