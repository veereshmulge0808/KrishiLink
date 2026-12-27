"""
Create a staff account, or give one a new password. Runs only on the server itself.

  python -m app.create_admin --phone 9XXXXXXXXX --name "Full Name"                    an administrator
  python -m app.create_admin --phone 9XXXXXXXXX --name "Full Name" --hub "Hub name"   hub staff for one hub
  python -m app.create_admin --phone 9XXXXXXXXX --new-password                        a forgotten password
"""
import argparse
import getpass

from app.database import SessionLocal
from app.models.enums import UserRole
from app.models.hub import Hub, HubStaff
from app.models.user import User
from app.schemas.auth import normalize_phone
from app.services.password_service import set_password

MIN_PASSWORD_LENGTH = 12
STAFF_ROLES = (UserRole.HUB_STAFF, UserRole.ADMIN, UserRole.SUPER_ADMIN)


def ask_password() -> str:
    password = getpass.getpass(f"Password (at least {MIN_PASSWORD_LENGTH} characters): ")
    if len(password) < MIN_PASSWORD_LENGTH:
        raise SystemExit(f"Use at least {MIN_PASSWORD_LENGTH} characters")
    if password != getpass.getpass("Repeat password: "):
        raise SystemExit("The passwords do not match")
    return password


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--phone", required=True)
    parser.add_argument("--name")
    parser.add_argument("--hub", help="name of the hub this person works at")
    parser.add_argument("--new-password", action="store_true")
    args = parser.parse_args()
    phone = normalize_phone(args.phone)
    with SessionLocal.begin() as db:
        user = db.query(User).filter_by(phone=phone).first()
        if args.new_password:
            if user is None or user.role not in STAFF_ROLES:
                raise SystemExit("There is no staff account with this phone number")
            set_password(db, user, ask_password())
            print(f"New password saved for {user.name}")
            return
        if user is not None:
            raise SystemExit("This phone number already has an account")
        if not (args.name or "").strip():
            raise SystemExit("Give a --name")
        hub = db.query(Hub).filter_by(name=args.hub).first() if args.hub else None
        if args.hub and hub is None:
            raise SystemExit("No such hub. The hubs are: " + ", ".join(name for (name,) in db.query(Hub.name).order_by(Hub.name)))
        user = User(phone=phone, name=args.name.strip(), role=UserRole.HUB_STAFF if hub else UserRole.ADMIN, language="en")
        db.add(user)
        db.flush()
        if hub:
            db.add(HubStaff(user_id=user.id, hub_id=hub.id))
        set_password(db, user, ask_password())
        print(f"{'Hub staff' if hub else 'Administrator'} created")


if __name__ == "__main__":
    main()
