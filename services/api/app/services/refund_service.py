"""Money to give back to buyers. It is sent by hand from the company's bank or UPI app and recorded here."""
import uuid

from sqlalchemy.orm import Session

from app.core.exceptions import ConflictException, NotFoundException
from app.models.enums import PaymentDirection, PaymentStatus
from app.models.order import Order
from app.models.payment import Payment
from app.models.user import User
from app.services.audit_service import audit
from app.services.settlement_service import check_new_payout_reference


def _refunds(db: Session):
    return db.query(Payment).filter(Payment.direction == PaymentDirection.OUT, Payment.order_id.isnot(None))


def refund_out(db: Session, refund: Payment) -> dict:
    order = db.get(Order, refund.order_id)
    paid_with = db.query(Payment.gateway_ref).filter_by(
        order_id=refund.order_id, direction=PaymentDirection.IN, status=PaymentStatus.SUCCESS).limit(1).scalar()
    return {
        "id": refund.id, "order_id": refund.order_id, "amount": refund.amount, "created_at": refund.created_at,
        "buyer_name": order.buyer.business_name, "buyer_phone": order.buyer.user.phone,
        "order_status": order.status, "paid_with": paid_with,
        "sent": refund.status == PaymentStatus.SUCCESS, "reference": refund.gateway_ref,
    }


def list_refunds(db: Session) -> list[dict]:
    """Every refund: the ones still to send first, oldest first, then the sent ones, newest first."""
    rows = _refunds(db).order_by(Payment.created_at).all()
    waiting = [row for row in rows if row.status == PaymentStatus.PENDING]
    sent = [row for row in reversed(rows) if row.status == PaymentStatus.SUCCESS]
    return [refund_out(db, row) for row in waiting + sent]


def mark_refund_sent(db: Session, refund_id: uuid.UUID, actor: User, reference: str) -> Payment:
    """Record a refund that was already sent."""
    refund = _refunds(db).filter(Payment.id == refund_id).with_for_update().first()
    if refund is None:
        raise NotFoundException("Refund", refund_id)
    if refund.status != PaymentStatus.PENDING:
        raise ConflictException("This refund is already recorded as sent")
    check_new_payout_reference(db, reference)
    refund.status, refund.gateway_ref = PaymentStatus.SUCCESS, reference
    audit(db, actor, "refund.sent", "order", refund.order_id, {"status": "PENDING"},
          {"status": "SUCCESS", "amount": refund.amount, "reference": reference})
    db.commit()
    db.refresh(refund)
    return refund
