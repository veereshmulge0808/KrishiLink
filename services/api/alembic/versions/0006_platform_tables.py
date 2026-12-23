"""Payments, ledger, forecasts, incidents, notifications and audit tables, plus lookup indexes.

Revision ID: 0006_platform_tables
Revises: 0005_order_address
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = '0006_platform_tables'
down_revision: Union[str, None] = '0005_order_address'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('events',
    sa.Column('id', sa.Integer().with_variant(sa.BigInteger(), 'postgresql'), autoincrement=True, nullable=False),
    sa.Column('type', sa.String(length=60), nullable=False),
    sa.Column('entity_id', sa.Uuid(), nullable=True),
    sa.Column('payload', sa.JSON(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_events_entity_id'), 'events', ['entity_id'], unique=False)
    op.create_index(op.f('ix_events_type'), 'events', ['type'], unique=False)
    op.create_table('ledger_entries',
    sa.Column('id', sa.Integer().with_variant(sa.BigInteger(), 'postgresql'), autoincrement=True, nullable=False),
    sa.Column('txn_id', sa.Uuid(), nullable=False),
    sa.Column('account', sa.String(length=40), nullable=False),
    sa.Column('party_id', sa.Uuid(), nullable=True),
    sa.Column('debit', sa.BigInteger(), nullable=False),
    sa.Column('credit', sa.BigInteger(), nullable=False),
    sa.Column('ref_type', sa.String(length=30), nullable=True),
    sa.Column('ref_id', sa.Uuid(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_ledger_entries_account'), 'ledger_entries', ['account'], unique=False)
    op.create_index(op.f('ix_ledger_entries_created_at'), 'ledger_entries', ['created_at'], unique=False)
    op.create_index(op.f('ix_ledger_entries_party_id'), 'ledger_entries', ['party_id'], unique=False)
    op.create_index(op.f('ix_ledger_entries_ref_id'), 'ledger_entries', ['ref_id'], unique=False)
    op.create_index(op.f('ix_ledger_entries_txn_id'), 'ledger_entries', ['txn_id'], unique=False)
    op.create_table('weather_daily',
    sa.Column('date', sa.Date(), nullable=False),
    sa.Column('location_key', sa.String(length=60), nullable=False),
    sa.Column('rain_mm', sa.Numeric(precision=6, scale=2), nullable=True),
    sa.Column('tmax', sa.Numeric(precision=4, scale=1), nullable=True),
    sa.Column('tmin', sa.Numeric(precision=4, scale=1), nullable=True),
    sa.Column('humidity', sa.Numeric(precision=5, scale=2), nullable=True),
    sa.Column('is_forecast', sa.Boolean(), nullable=False),
    sa.PrimaryKeyConstraint('date', 'location_key', 'is_forecast')
    )
    op.create_table('audit_log',
    sa.Column('id', sa.Integer().with_variant(sa.BigInteger(), 'postgresql'), autoincrement=True, nullable=False),
    sa.Column('user_id', sa.Uuid(), nullable=True),
    sa.Column('action', sa.String(length=60), nullable=False),
    sa.Column('entity', sa.String(length=40), nullable=False),
    sa.Column('entity_id', sa.Uuid(), nullable=True),
    sa.Column('before', sa.JSON(), nullable=True),
    sa.Column('after', sa.JSON(), nullable=True),
    sa.Column('ip', sa.String(length=50), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_audit_log_action'), 'audit_log', ['action'], unique=False)
    op.create_index(op.f('ix_audit_log_created_at'), 'audit_log', ['created_at'], unique=False)
    op.create_index(op.f('ix_audit_log_entity'), 'audit_log', ['entity'], unique=False)
    op.create_index(op.f('ix_audit_log_entity_id'), 'audit_log', ['entity_id'], unique=False)
    op.create_index(op.f('ix_audit_log_user_id'), 'audit_log', ['user_id'], unique=False)
    op.create_table('demand_forecasts',
    sa.Column('date', sa.Date(), nullable=False),
    sa.Column('hub_id', sa.Uuid(), nullable=False),
    sa.Column('crop_id', sa.Uuid(), nullable=False),
    sa.Column('q10', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('q50', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('q90', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('model_version', sa.String(length=30), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['crop_id'], ['crops.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['hub_id'], ['hubs.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('date', 'hub_id', 'crop_id', 'model_version')
    )
    op.create_table('market_prices',
    sa.Column('date', sa.Date(), nullable=False),
    sa.Column('market', sa.String(length=80), nullable=False),
    sa.Column('crop_id', sa.Uuid(), nullable=False),
    sa.Column('min_price', sa.Numeric(precision=8, scale=2), nullable=True),
    sa.Column('max_price', sa.Numeric(precision=8, scale=2), nullable=True),
    sa.Column('modal_price', sa.Numeric(precision=8, scale=2), nullable=True),
    sa.Column('arrivals_qtl', sa.Numeric(precision=12, scale=2), nullable=True),
    sa.Column('source', sa.String(length=30), nullable=True),
    sa.ForeignKeyConstraint(['crop_id'], ['crops.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('date', 'market', 'crop_id')
    )
    op.create_table('notifications',
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('channel', sa.String(length=10), nullable=False),
    sa.Column('template', sa.String(length=60), nullable=False),
    sa.Column('payload', sa.JSON(), nullable=True),
    sa.Column('status', sa.String(length=10), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_notifications_user_id'), 'notifications', ['user_id'], unique=False)
    op.create_table('payments',
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('party_id', sa.Uuid(), nullable=False),
    sa.Column('direction', postgresql.ENUM('IN', 'OUT', name='payment_direction', create_type=False), nullable=False),
    sa.Column('amount', sa.BigInteger(), nullable=False),
    sa.Column('status', postgresql.ENUM('PENDING', 'SUCCESS', 'FAILED', 'REFUNDED', name='payment_status', create_type=False), nullable=False),
    sa.Column('gateway_ref', sa.String(length=80), nullable=True),
    sa.Column('order_id', sa.Uuid(), nullable=True),
    sa.Column('settlement_id', sa.Uuid(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['party_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_payments_order_id'), 'payments', ['order_id'], unique=False)
    op.create_index(op.f('ix_payments_party_id'), 'payments', ['party_id'], unique=False)
    op.create_index(op.f('ix_payments_settlement_id'), 'payments', ['settlement_id'], unique=False)
    op.create_table('price_forecasts',
    sa.Column('date', sa.Date(), nullable=False),
    sa.Column('crop_id', sa.Uuid(), nullable=False),
    sa.Column('market', sa.String(length=80), nullable=False),
    sa.Column('p10', sa.Numeric(precision=8, scale=2), nullable=False),
    sa.Column('p50', sa.Numeric(precision=8, scale=2), nullable=False),
    sa.Column('p90', sa.Numeric(precision=8, scale=2), nullable=False),
    sa.Column('model_version', sa.String(length=30), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['crop_id'], ['crops.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('date', 'crop_id', 'market', 'model_version')
    )
    op.create_table('incidents',
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('trip_id', sa.Uuid(), nullable=True),
    sa.Column('type', sa.String(length=30), nullable=False),
    sa.Column('notes', sa.String(length=500), nullable=True),
    sa.Column('reported_by', sa.Uuid(), nullable=True),
    sa.Column('resolved', sa.Boolean(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['reported_by'], ['users.id'], ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['trip_id'], ['trips.id'], ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_incidents_trip_id'), 'incidents', ['trip_id'], unique=False)
    op.drop_constraint(op.f('crops_slug_key'), 'crops', type_='unique')
    op.create_index(op.f('ix_crops_slug'), 'crops', ['slug'], unique=True)
    op.create_index(op.f('ix_farmer_listings_crop_id'), 'farmer_listings', ['crop_id'], unique=False)
    op.create_index(op.f('ix_farmer_listings_farmer_id'), 'farmer_listings', ['farmer_id'], unique=False)
    op.create_index(op.f('ix_farmer_listings_listing_date'), 'farmer_listings', ['listing_date'], unique=False)
    op.create_index(op.f('ix_farmer_listings_status'), 'farmer_listings', ['status'], unique=False)
    op.create_index(op.f('ix_hub_receipts_hub_id'), 'hub_receipts', ['hub_id'], unique=False)
    op.create_index(op.f('ix_hub_receipts_trip_id'), 'hub_receipts', ['trip_id'], unique=False)
    op.create_index(op.f('ix_hub_stock_status_history_crop_id'), 'hub_stock_status_history', ['crop_id'], unique=False)
    op.create_index(op.f('ix_hub_stock_status_history_hub_id'), 'hub_stock_status_history', ['hub_id'], unique=False)
    op.create_index(op.f('ix_location_pings_driver_id'), 'location_pings', ['driver_id'], unique=False)
    op.create_index(op.f('ix_order_items_order_id'), 'order_items', ['order_id'], unique=False)
    op.drop_constraint(op.f('orders_idempotency_key_key'), 'orders', type_='unique')
    op.create_index(op.f('ix_orders_buyer_id'), 'orders', ['buyer_id'], unique=False)
    op.create_index(op.f('ix_orders_delivery_date'), 'orders', ['delivery_date'], unique=False)
    op.create_index(op.f('ix_orders_delivery_hub_id'), 'orders', ['delivery_hub_id'], unique=False)
    op.create_index(op.f('ix_orders_idempotency_key'), 'orders', ['idempotency_key'], unique=True)
    op.create_index(op.f('ix_orders_status'), 'orders', ['status'], unique=False)
    op.drop_constraint(op.f('pickup_receipts_client_event_id_key'), 'pickup_receipts', type_='unique')
    op.create_index(op.f('ix_pickup_receipts_client_event_id'), 'pickup_receipts', ['client_event_id'], unique=True)
    op.create_index(op.f('ix_pickup_receipts_trip_stop_id'), 'pickup_receipts', ['trip_stop_id'], unique=False)
    op.create_index(op.f('ix_settlements_farmer_id'), 'settlements', ['farmer_id'], unique=False)
    op.create_index(op.f('ix_settlements_settle_date'), 'settlements', ['settle_date'], unique=False)
    op.create_index(op.f('ix_stock_ledger_created_at'), 'stock_ledger', ['created_at'], unique=False)
    op.create_index(op.f('ix_stock_ledger_crop_id'), 'stock_ledger', ['crop_id'], unique=False)
    op.create_index(op.f('ix_stock_ledger_hub_id'), 'stock_ledger', ['hub_id'], unique=False)
    op.create_index(op.f('ix_stock_ledger_ref_id'), 'stock_ledger', ['ref_id'], unique=False)
    op.create_index(op.f('ix_trip_stops_trip_id'), 'trip_stops', ['trip_id'], unique=False)
    op.create_index(op.f('ix_trips_driver_id'), 'trips', ['driver_id'], unique=False)
    op.create_index(op.f('ix_trips_status'), 'trips', ['status'], unique=False)
    op.drop_constraint(op.f('users_phone_key'), 'users', type_='unique')
    op.create_index(op.f('ix_users_phone'), 'users', ['phone'], unique=True)
    op.drop_constraint(op.f('vehicles_reg_no_key'), 'vehicles', type_='unique')
    op.create_index(op.f('ix_vehicles_reg_no'), 'vehicles', ['reg_no'], unique=True)


def downgrade() -> None:
    op.drop_index(op.f('ix_vehicles_reg_no'), table_name='vehicles')
    op.create_unique_constraint(op.f('vehicles_reg_no_key'), 'vehicles', ['reg_no'], postgresql_nulls_not_distinct=False)
    op.drop_index(op.f('ix_users_phone'), table_name='users')
    op.create_unique_constraint(op.f('users_phone_key'), 'users', ['phone'], postgresql_nulls_not_distinct=False)
    op.drop_index(op.f('ix_trips_status'), table_name='trips')
    op.drop_index(op.f('ix_trips_driver_id'), table_name='trips')
    op.drop_index(op.f('ix_trip_stops_trip_id'), table_name='trip_stops')
    op.drop_index(op.f('ix_stock_ledger_ref_id'), table_name='stock_ledger')
    op.drop_index(op.f('ix_stock_ledger_hub_id'), table_name='stock_ledger')
    op.drop_index(op.f('ix_stock_ledger_crop_id'), table_name='stock_ledger')
    op.drop_index(op.f('ix_stock_ledger_created_at'), table_name='stock_ledger')
    op.drop_index(op.f('ix_settlements_settle_date'), table_name='settlements')
    op.drop_index(op.f('ix_settlements_farmer_id'), table_name='settlements')
    op.drop_index(op.f('ix_pickup_receipts_trip_stop_id'), table_name='pickup_receipts')
    op.drop_index(op.f('ix_pickup_receipts_client_event_id'), table_name='pickup_receipts')
    op.create_unique_constraint(op.f('pickup_receipts_client_event_id_key'), 'pickup_receipts', ['client_event_id'], postgresql_nulls_not_distinct=False)
    op.drop_index(op.f('ix_orders_status'), table_name='orders')
    op.drop_index(op.f('ix_orders_idempotency_key'), table_name='orders')
    op.drop_index(op.f('ix_orders_delivery_hub_id'), table_name='orders')
    op.drop_index(op.f('ix_orders_delivery_date'), table_name='orders')
    op.drop_index(op.f('ix_orders_buyer_id'), table_name='orders')
    op.create_unique_constraint(op.f('orders_idempotency_key_key'), 'orders', ['idempotency_key'], postgresql_nulls_not_distinct=False)
    op.drop_index(op.f('ix_order_items_order_id'), table_name='order_items')
    op.drop_index(op.f('ix_location_pings_driver_id'), table_name='location_pings')
    op.drop_index(op.f('ix_hub_stock_status_history_hub_id'), table_name='hub_stock_status_history')
    op.drop_index(op.f('ix_hub_stock_status_history_crop_id'), table_name='hub_stock_status_history')
    op.drop_index(op.f('ix_hub_receipts_trip_id'), table_name='hub_receipts')
    op.drop_index(op.f('ix_hub_receipts_hub_id'), table_name='hub_receipts')
    op.drop_index(op.f('ix_farmer_listings_status'), table_name='farmer_listings')
    op.drop_index(op.f('ix_farmer_listings_listing_date'), table_name='farmer_listings')
    op.drop_index(op.f('ix_farmer_listings_farmer_id'), table_name='farmer_listings')
    op.drop_index(op.f('ix_farmer_listings_crop_id'), table_name='farmer_listings')
    op.drop_index(op.f('ix_crops_slug'), table_name='crops')
    op.create_unique_constraint(op.f('crops_slug_key'), 'crops', ['slug'], postgresql_nulls_not_distinct=False)
    op.drop_index(op.f('ix_incidents_trip_id'), table_name='incidents')
    op.drop_table('incidents')
    op.drop_table('price_forecasts')
    op.drop_index(op.f('ix_payments_settlement_id'), table_name='payments')
    op.drop_index(op.f('ix_payments_party_id'), table_name='payments')
    op.drop_index(op.f('ix_payments_order_id'), table_name='payments')
    op.drop_table('payments')
    op.drop_index(op.f('ix_notifications_user_id'), table_name='notifications')
    op.drop_table('notifications')
    op.drop_table('market_prices')
    op.drop_table('demand_forecasts')
    op.drop_index(op.f('ix_audit_log_user_id'), table_name='audit_log')
    op.drop_index(op.f('ix_audit_log_entity_id'), table_name='audit_log')
    op.drop_index(op.f('ix_audit_log_entity'), table_name='audit_log')
    op.drop_index(op.f('ix_audit_log_created_at'), table_name='audit_log')
    op.drop_index(op.f('ix_audit_log_action'), table_name='audit_log')
    op.drop_table('audit_log')
    op.drop_table('weather_daily')
    op.drop_index(op.f('ix_ledger_entries_txn_id'), table_name='ledger_entries')
    op.drop_index(op.f('ix_ledger_entries_ref_id'), table_name='ledger_entries')
    op.drop_index(op.f('ix_ledger_entries_party_id'), table_name='ledger_entries')
    op.drop_index(op.f('ix_ledger_entries_created_at'), table_name='ledger_entries')
    op.drop_index(op.f('ix_ledger_entries_account'), table_name='ledger_entries')
    op.drop_table('ledger_entries')
    op.drop_index(op.f('ix_events_type'), table_name='events')
    op.drop_index(op.f('ix_events_entity_id'), table_name='events')
    op.drop_table('events')
