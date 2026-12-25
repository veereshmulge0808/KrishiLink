from datetime import date

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError

from app.core.clock import ist_today
from app.models.enums import Grade, LedgerReason, TransferStatus, TripType, TripStatus, StopType, OrderStatus
from app.models.listing import FarmerListing, PickupReceipt
from app.models.platform import Setting
from app.models.payment import LedgerEntry, Payment, Settlement
from app.models.stock import StockLedger
from app.services import transfer_service
from app.services.settlement_service import approve_settlement, calculate_settlements
from app.services.trip_service import create_and_assign_trip, transition_trip
from app.services.order_service import create_buyer_order, confirm_order_delivery
from app.schemas.order import OrderCreate, OrderItemCreate, DeliveryItemReport
from app.core.exceptions import KrishiLinkException
from app.core.exceptions import ConflictException
from app.core.exceptions import ForbiddenException
from app.routers.hubs import api_hub_weigh_in
from app.routers.auth import api_demo_login, DemoLoginIn
from app.config import settings
from app.models.enums import UserRole
from app.models.crop import Crop
from app.models.order import Order, OrderItem
from app.models.trip import Trip
from app.models.user import Buyer, User, Vehicle
from app.seed_dev import require_demo_database, DEMO_DB
from fastapi import HTTPException
import pytest


def test_transfer_lifecycle_reconciles_both_hub_ledgers(db_session, seed_data):
    f = seed_data
    db_session.add(StockLedger(hub_id=f["village_hub"].id, crop_id=f["tomato"].id, delta_kg=80, reason=LedgerReason.ADJUSTMENT))
    db_session.commit()
    transfer = transfer_service.create_transfer(db_session, f["admin_user"], from_hub_id=f["village_hub"].id, to_hub_id=f["main_hub"].id, crop_id=f["tomato"].id, requested_kg=50)
    transfer = transfer_service.approve_transfer(db_session, transfer.id, f["admin_user"])
    trip = create_and_assign_trip(db_session, admin_user_id=f["admin_user"].id, driver_user_id=f["driver_user"].id, vehicle_id=f["vehicle"].id, trip_type=TripType.TRANSFER, origin_hub_id=f["village_hub"].id, dest_hub_id=f["main_hub"].id, stops_data=[{"type": StopType.HUB.value, "hub_id": str(f["main_hub"].id)}])
    transfer = transfer_service.assign_transfer(db_session, transfer.id, trip.id)
    assert transfer.status == TransferStatus.ASSIGNED
    assert transfer.trip_id == trip.id
    transfer = transfer_service.dispatch_transfer(db_session, transfer.id, trip.id, 48, f["admin_user"])
    assert transfer.status == TransferStatus.IN_TRANSIT
    with pytest.raises(ConflictException):
        transfer_service.dispatch_transfer(db_session, transfer.id, trip.id, 48, f["admin_user"])
    with pytest.raises(ConflictException):
        transfer_service.receive_transfer(db_session, transfer.id, 46, f["hub_staff_user"])
    for status in (TripStatus.ACKNOWLEDGED, TripStatus.STARTED, TripStatus.AT_HUB):
        transition_trip(db_session, trip.id, status, f["driver_user"])
    transfer = transfer_service.receive_transfer(db_session, transfer.id, 46, f["hub_staff_user"])
    assert transfer.status == TransferStatus.RECEIVED
    with pytest.raises(ConflictException):
        transfer_service.receive_transfer(db_session, transfer.id, 46, f["hub_staff_user"])
    entries = db_session.scalars(select(StockLedger).where(StockLedger.ref_id == transfer.id)).all()
    assert [(entry.reason, float(entry.delta_kg)) for entry in entries] == [(LedgerReason.TRANSFER_OUT, -48.0), (LedgerReason.TRANSFER_IN, 46.0)]


def test_settlement_is_verified_and_payout_remains_pending(db_session, seed_data):
    f = seed_data
    today = ist_today()
    listing = FarmerListing(farmer_id=f["farmer_user"].id, crop_id=f["tomato"].id, listing_date=today, est_kg=20, status="COLLECTED", min_kg_applied=20)
    db_session.add(listing)
    db_session.flush()
    trip = create_and_assign_trip(db_session, admin_user_id=f["admin_user"].id, driver_user_id=f["driver_user"].id, vehicle_id=f["vehicle"].id, trip_type=TripType.FIRST_MILE, stops_data=[{"type": StopType.PICKUP.value, "farmer_id": str(f["farmer_user"].id)}])
    stop = trip.stops[0]
    db_session.add(PickupReceipt(trip_stop_id=stop.id, listing_id=listing.id, crop_id=f["tomato"].id, kg_received=10, grade=Grade.A, farmer_confirmed=True))
    db_session.add(PickupReceipt(trip_stop_id=stop.id, listing_id=listing.id, crop_id=f["tomato"].id, kg_received=5, grade=Grade.REJECT, farmer_confirmed=True))
    db_session.commit()

    assert calculate_settlements(db_session, today) == []
    from app.models.trip import HubReceipt
    db_session.add(HubReceipt(
        trip_id=trip.id, hub_id=f["main_hub"].id, crop_id=f["tomato"].id,
        kg_driver=15, kg_hub=15, grade_a_kg=8, grade_b_kg=0, reject_kg=7,
    ))
    db_session.commit()

    settlement, = calculate_settlements(db_session, today)
    assert float(settlement.accepted_kg) == 8
    assert settlement.gross == 20800
    assert settlement.net == 20800  # the farmer gets the full price

    # The team can still set deductions, and a statement that is not approved yet follows them
    db_session.add_all([Setting(key="commission_pct", value=5), Setting(key="logistics_share_pct", value=3)])
    db_session.commit()
    settlement, = calculate_settlements(db_session, today)
    assert (settlement.commission, settlement.logistics_share, settlement.net) == (1040, 624, 19136)
    approve_settlement(db_session, settlement.id, f["admin_user"])
    payment = db_session.scalar(select(Payment).where(Payment.settlement_id == settlement.id))
    assert payment.status.value == "PENDING"
    assert settlement.status == "APPROVED"
    entries = db_session.scalars(select(LedgerEntry).where(LedgerEntry.ref_id == settlement.id)).all()
    assert sum(row.debit for row in entries) == sum(row.credit for row in entries) == settlement.net


def test_delivery_uses_secret_code_and_verified_quantities(db_session, seed_data):
    f = seed_data
    db_session.add(StockLedger(hub_id=f["main_hub"].id, crop_id=f["tomato"].id, delta_kg=40, reason=LedgerReason.ADJUSTMENT))
    db_session.commit()
    order = create_buyer_order(db_session, f["buyer_user"].id, OrderCreate(delivery_date=ist_today(), items=[OrderItemCreate(crop_id=f["tomato"].id, qty_kg=10)]))
    code = order.delivery_code
    assert code and len(code) == 4
    order.status = OrderStatus.OUT_FOR_DELIVERY
    db_session.commit()
    report = [DeliveryItemReport(crop_id=f["tomato"].id, received_kg=8, rejected_kg=2)]
    with pytest.raises(KrishiLinkException):
        confirm_order_delivery(db_session, order_id=order.id, actor=f["buyer_user"], otp="0000", items=report)
    with pytest.raises(KrishiLinkException):
        confirm_order_delivery(db_session, order_id=order.id, actor=f["buyer_user"], otp=code, items=[DeliveryItemReport(crop_id=f["tomato"].id, received_kg=11)])
    order = confirm_order_delivery(db_session, order_id=order.id, actor=f["buyer_user"], otp=code, items=report)
    assert order.status == OrderStatus.DELIVERED
    assert float(order.items[0].delivered_kg) == 8
    assert float(order.items[0].rejected_kg) == 2


def test_hub_staff_cannot_reconcile_an_unassigned_hub(db_session, seed_data):
    f = seed_data
    with pytest.raises(ForbiddenException):
        api_hub_weigh_in(id=f["village_hub"].id, crop_id=f["tomato"].id, kg_hub=1, current_user=f["hub_staff_user"], db=db_session)


def test_demo_login_issues_token_only_for_fixed_allowlisted_identity(db_session, monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    monkeypatch.setattr(settings, "ENABLE_DEMO_MODE", False)
    monkeypatch.setattr(settings, "DATABASE_URL", "sqlite+pysqlite:///" + DEMO_DB.as_posix())
    buyer = User(phone="+919999002001", name="Demo Buyer", role=UserRole.BUYER)
    db_session.add_all([buyer, User(phone="+919999005001", name="Demo Admin", role=UserRole.ADMIN)])
    db_session.commit()
    with pytest.raises(HTTPException) as disabled:
        api_demo_login(DemoLoginIn(role=UserRole.BUYER), db_session)
    assert disabled.value.status_code == 404

    monkeypatch.setattr(settings, "ENABLE_DEMO_MODE", True)
    for staff in (UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_STAFF):
        with pytest.raises(HTTPException):
            api_demo_login(DemoLoginIn(role=staff), db_session)
    result = api_demo_login(DemoLoginIn(role=UserRole.BUYER), db_session)
    assert result["user"]["id"] == str(buyer.id)
    assert result["user"]["role"] == "buyer"
    assert result["demo_mode"] is True
    assert result["access_token"] and result["access_token"] != "demo-session"


def test_demo_seed_refuses_non_demo_sqlite_database(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    monkeypatch.setattr(settings, "ENABLE_DEMO_MODE", True)
    monkeypatch.setattr(settings, "MOCK_OTP", True)
    monkeypatch.setattr(settings, "DATABASE_URL", "sqlite+pysqlite:///:memory:")
    with pytest.raises(SystemExit, match="Refusing demo seed"):
        require_demo_database()


def test_deleting_people_or_crops_never_deletes_business_records(db_session, seed_data):
    buyer, driver, tomato = seed_data["buyer_user"].id, seed_data["driver_user"].id, seed_data["tomato"].id
    order = Order(buyer_id=buyer, delivery_date=ist_today(), total=100)
    order.items.append(OrderItem(crop_id=tomato, qty_kg=10))
    trip = Trip(driver_id=driver, vehicle_id=seed_data["vehicle"].id, type=TripType.LAST_MILE,
                assigned_by=seed_data["admin_user"].id)
    unused = User(phone="+919800000099", role=UserRole.BUYER, name="Never ordered")
    unused.buyer_profile = Buyer(business_name="Never ordered")
    db_session.add_all([order, trip, unused])
    db_session.commit()

    for table, key in ((User, buyer), (User, driver), (Crop, tomato), (Vehicle, seed_data["vehicle"].id)):
        with pytest.raises(IntegrityError):
            db_session.execute(delete(table).where(table.id == key))
        db_session.rollback()
    assert (db_session.query(Order).count(), db_session.query(Trip).count()) == (1, 1)

    db_session.execute(delete(User).where(User.id == unused.id))  # nothing depends on this account
    db_session.commit()
    assert db_session.query(Buyer).filter_by(business_name="Never ordered").count() == 0
