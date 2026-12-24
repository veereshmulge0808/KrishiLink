"""Deleting a person, crop, hub or vehicle no longer deletes the orders, trips, stock and payments that name it.

The database now refuses such a delete. Accounts without any business records can still be deleted.

Revision ID: 0007_keep_business_records
Revises: 0006_platform_tables
"""
from alembic import op
import sqlalchemy as sa

revision = "0007_keep_business_records"
down_revision = "0006_platform_tables"
branch_labels = None
depends_on = None

# table, column, table it points to
KEYS = [
    ("orders", "buyer_id", "buyers"),
    ("order_items", "crop_id", "crops"),
    ("trips", "driver_id", "drivers"),
    ("trips", "vehicle_id", "vehicles"),
    ("trips", "assigned_by", "users"),
    ("hub_receipts", "hub_id", "hubs"),
    ("hub_receipts", "crop_id", "crops"),
    ("transfer_requests", "from_hub_id", "hubs"),
    ("transfer_requests", "to_hub_id", "hubs"),
    ("transfer_requests", "crop_id", "crops"),
    ("farmer_listings", "farmer_id", "farmers"),
    ("farmer_listings", "crop_id", "crops"),
    ("pickup_receipts", "trip_stop_id", "trip_stops"),
    ("pickup_receipts", "crop_id", "crops"),
    ("stock_ledger", "hub_id", "hubs"),
    ("stock_ledger", "crop_id", "crops"),
    ("published_prices", "crop_id", "crops"),
    ("payments", "party_id", "users"),
    ("settlements", "farmer_id", "farmers"),
]


def _set_rule(rule: str) -> None:
    inspector = sa.inspect(op.get_bind())
    for table, column, target in KEYS:
        key = next(key for key in inspector.get_foreign_keys(table) if key["constrained_columns"] == [column])
        op.drop_constraint(key["name"], table, type_="foreignkey")
        op.create_foreign_key(key["name"], table, target, [column], key["referred_columns"], ondelete=rule)


def upgrade() -> None:
    _set_rule("RESTRICT")


def downgrade() -> None:
    _set_rule("CASCADE")
