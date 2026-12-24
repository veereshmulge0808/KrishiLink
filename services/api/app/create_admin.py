"""Create an administrator account: python -m app.create_admin --phone 9XXXXXXXXX --name "Full Name"."""
import argparse
import getpass

from app.database import SessionLocal
from app.models.enums import UserRole
from app.models.user import PasswordCredential, User
from app.schemas.auth import normalize_phone
from app.services.password_service import hash_password

MIN_PASSWORD_LENGTH = 12


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--phone", required=True)
    parser.add_argument("--name", required=True)
    args = parser.parse_args()
    phone = normalize_phone(args.phone)
    password = getpass.getpass("Password (at least 12 characters): ")
    if len(password) < MIN_PASSWORD_LENGTH:
        raise SystemExit(f"Use at least {MIN_PASSWORD_LENGTH} characters")
    if password != getpass.getpass("Repeat password: "):
        raise SystemExit("The passwords do not match")
    with SessionLocal.begin() as db:
        if db.query(User.id).filter_by(phone=phone).first():
            raise SystemExit("This phone number already has an account")
        user = User(phone=phone, name=args.name.strip(), role=UserRole.ADMIN, language="en")
        db.add(user)
        db.flush()
        db.add(PasswordCredential(user_id=user.id, password_hash=hash_password(password)))
    print("Administrator created")


if __name__ == "__main__":
    main()
