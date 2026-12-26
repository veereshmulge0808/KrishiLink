/** Data the operations team manages: people, vehicles, orders, money and business rules. */
import { AlertItem, BuyerProfile, DriverProfile, FarmerProfile, FarmerSettlement, Order, Trip, TripStop, Vehicle } from '../../types';
import { API_DEMO_MODE, ApiError, delay, requestApi } from './client';
import { mockDb } from './mock/db';
import type { ClosingTimes } from '../closing';
import type { Fees } from '../fees';

const at = (path: string, id: string, action = '') => `${path}/${encodeURIComponent(id)}${action}`;

async function list<T>(path: string): Promise<T[]> {
  return (await requestApi<{ items: T[] }>(path)).items;
}

function demoRecord<T>(records: T[], match: (record: T) => boolean, label: string): T {
  const record = records.find(match);
  if (!record) throw new ApiError('NOT_FOUND', `${label} not found`);
  return record;
}

// ==================== FARMERS ====================

export type FarmerRecord = Omit<FarmerProfile, 'nearest_hub_id' | 'taluk' | 'district' | 'village' | 'land_acres' | 'upi_id'> & {
  name: string;
  phone: string;
  village: string | null;
  taluk: string | null;
  district: string | null;
  nearest_hub_id: string | null;
  nearest_hub_name: string | null;
  land_acres: number | null;
  upi_id: string | null;
  approved: boolean;
};

export interface FarmerInput {
  name: string;
  village: string;
  taluk?: string;
  district?: string;
  nearest_hub_id?: string;
  default_min_kg?: number;
  land_acres?: number;
  upi_id?: string;
  lat?: number;
  lng?: number;
}

export interface NewAccount {
  phone: string;
  password: string;
}

function demoFarmerRecord(farmer: FarmerProfile): FarmerRecord {
  const user = mockDb.users.find((u) => u.id === farmer.user_id);
  return {
    ...farmer,
    name: user?.name ?? 'Farmer',
    phone: user?.phone ?? '',
    nearest_hub_name: mockDb.hubs.find((h) => h.id === farmer.nearest_hub_id)?.name ?? null,
    land_acres: farmer.land_acres ?? null,
    upi_id: farmer.upi_id ?? null,
    approved: true,
  };
}

export async function getFarmersList(): Promise<FarmerRecord[]> {
  if (!API_DEMO_MODE) return list('/admin/farmers');
  await delay(150);
  return mockDb.farmers.map(demoFarmerRecord);
}

export async function createFarmer(data: FarmerInput & NewAccount): Promise<FarmerRecord> {
  if (!API_DEMO_MODE) return requestApi('/admin/farmers', 'POST', data);
  const id = `u_farmer_${Date.now()}`;
  mockDb.users.push({ id, phone: data.phone, name: data.name, role: 'farmer', language: 'kn' });
  mockDb.farmers.unshift({
    user_id: id,
    village: data.village,
    taluk: data.taluk ?? '',
    district: data.district ?? '',
    nearest_hub_id: data.nearest_hub_id ?? '',
    default_min_kg: data.default_min_kg ?? 20,
    land_acres: data.land_acres,
    upi_id: data.upi_id,
    reliability_score: 5,
  });
  return demoFarmerRecord(mockDb.farmers[0]);
}

export async function updateFarmer(id: string, data: Partial<FarmerInput> & { approved?: boolean }): Promise<FarmerRecord> {
  if (!API_DEMO_MODE) return requestApi(at('/admin/farmers', id), 'PUT', data);
  const farmer = demoRecord(mockDb.farmers, (f) => f.user_id === id, 'Farmer');
  const { name, lat, lng, approved: _approved, ...profile } = data;
  Object.assign(farmer, profile);
  if (lat != null && lng != null) farmer.location = { lat, lng };
  const user = mockDb.users.find((u) => u.id === id);
  if (user && name) user.name = name;
  return demoFarmerRecord(farmer);
}

// ==================== BUYERS ====================

export type BuyerRecord = Omit<BuyerProfile, 'location' | 'address' | 'delivery_hub_id' | 'credit_due' | 'business_type'> & {
  name: string;
  phone: string;
  business_type: string | null;
  address: string | null;
  location: BuyerProfile['location'] | null;
  delivery_hub_id: string | null;
  delivery_hub_name: string | null;
  credit_due: number; // paise still unpaid
  approved: boolean;
};

export interface BuyerInput {
  business_name?: string;
  address?: string;
  delivery_hub_id?: string;
  credit_limit?: number;
  credit_days?: number;
  approved?: boolean;
  lat?: number;
  lng?: number;
}

function demoBuyerRecord(buyer: BuyerProfile): BuyerRecord {
  const user = mockDb.users.find((u) => u.id === buyer.user_id);
  return {
    ...buyer,
    name: user?.name ?? buyer.business_name,
    phone: user?.phone ?? '',
    delivery_hub_name: mockDb.hubs.find((h) => h.id === buyer.delivery_hub_id)?.name ?? null,
    credit_due: buyer.credit_due ?? 0,
    approved: true,
  };
}

export async function getBuyersList(): Promise<BuyerRecord[]> {
  if (!API_DEMO_MODE) return list('/admin/buyers');
  await delay(150);
  return mockDb.buyers.map(demoBuyerRecord);
}

export async function updateBuyer(id: string, data: BuyerInput): Promise<BuyerRecord> {
  if (!API_DEMO_MODE) return requestApi(at('/admin/buyers', id), 'PUT', data);
  const buyer = demoRecord(mockDb.buyers, (b) => b.user_id === id, 'Buyer');
  const { approved: _approved, lat, lng, ...profile } = data;
  Object.assign(buyer, profile);
  if (lat != null && lng != null) buyer.location = { lat, lng };
  return demoBuyerRecord(buyer);
}

// ==================== DRIVERS & VEHICLES ====================

export type DriverRecord = Omit<DriverProfile, 'vehicle_id' | 'home_hub_id' | 'licence_no' | 'vehicle'> & {
  name: string;
  phone: string;
  is_active: boolean;
  licence_no: string | null;
  vehicle_id: string | null;
  vehicle: Vehicle | null;
  home_hub_id: string | null;
  home_hub_name: string | null;
};

export interface DriverInput {
  name?: string;
  licence_no?: string;
  vehicle_id?: string | null;
  home_hub_id?: string | null;
  on_duty?: boolean;
  is_active?: boolean;
}

function demoDriverRecord(driver: DriverProfile): DriverRecord {
  const user = mockDb.users.find((u) => u.id === driver.user_id);
  return {
    ...driver,
    name: user?.name ?? 'Driver',
    phone: user?.phone ?? '',
    is_active: true,
    vehicle: mockDb.vehicles.find((v) => v.id === driver.vehicle_id) ?? null,
    home_hub_name: mockDb.hubs.find((h) => h.id === driver.home_hub_id)?.name ?? null,
  };
}

export async function getDriversList(): Promise<DriverRecord[]> {
  if (!API_DEMO_MODE) return list('/admin/drivers');
  await delay(150);
  return mockDb.drivers.map(demoDriverRecord);
}

export async function createDriver(data: DriverInput & NewAccount & { name: string; licence_no: string }): Promise<DriverRecord> {
  if (!API_DEMO_MODE) return requestApi('/admin/drivers', 'POST', data);
  const id = `u_driver_${Date.now()}`;
  mockDb.users.push({ id, phone: data.phone, name: data.name, role: 'driver', language: 'kn' });
  mockDb.drivers.unshift({
    user_id: id,
    licence_no: data.licence_no,
    vehicle_id: data.vehicle_id ?? '',
    home_hub_id: data.home_hub_id ?? '',
    on_duty: false,
  });
  return demoDriverRecord(mockDb.drivers[0]);
}

export async function updateDriver(id: string, data: DriverInput): Promise<DriverRecord> {
  if (!API_DEMO_MODE) return requestApi(at('/admin/drivers', id), 'PUT', data);
  const driver = demoRecord(mockDb.drivers, (d) => d.user_id === id, 'Driver');
  const { name, is_active: _active, ...profile } = data;
  Object.assign(driver, profile);
  const user = mockDb.users.find((u) => u.id === id);
  if (user && name) user.name = name;
  return demoDriverRecord(driver);
}

export async function getVehicles(): Promise<Vehicle[]> {
  if (!API_DEMO_MODE) return list('/admin/vehicles');
  await delay(120);
  return [...mockDb.vehicles];
}

export async function createVehicle(data: Pick<Vehicle, 'reg_no' | 'type' | 'capacity_kg' | 'ownership'>): Promise<Vehicle> {
  if (!API_DEMO_MODE) return requestApi('/admin/vehicles', 'POST', data);
  const vehicle: Vehicle = { ...data, id: `veh_${Date.now()}`, active: true };
  mockDb.vehicles.push(vehicle);
  return vehicle;
}

// ==================== ORDERS ====================

export async function getAdminOrders(): Promise<Order[]> {
  if (!API_DEMO_MODE) return list('/admin/orders');
  await delay(180);
  return mockDb.orders.map((order) => ({
    ...order,
    buyer_name: order.buyer?.business_name ?? mockDb.buyers.find((b) => b.user_id === order.buyer_id)?.business_name,
  }));
}

/** Confirms the payment and how much of each crop the buyer will get. */
export async function allocateOrder(
  id: string,
  data: { items: { crop_id: string; confirmed_kg: number }[]; payment_reference?: string },
): Promise<Order> {
  if (!API_DEMO_MODE) return requestApi(at('/admin/orders', id, '/allocate'), 'POST', data);
  await delay(200);
  const order = demoRecord(mockDb.orders, (o) => o.id === id, 'Order');
  for (const { crop_id, confirmed_kg } of data.items) {
    const item = order.items.find((it) => it.crop_id === crop_id);
    if (item) item.confirmed_kg = confirmed_kg;
  }
  if (order.status === 'PLACED') order.status = 'CONFIRMED';
  return order;
}

export async function cancelOrderAsAdmin(id: string): Promise<Order> {
  if (!API_DEMO_MODE) return requestApi(at('/admin/orders', id, '/cancel'), 'POST');
  const order = demoRecord(mockDb.orders, (o) => o.id === id, 'Order');
  order.status = 'CANCELLED';
  return order;
}

// ==================== TRIPS ====================

/** Cancels a trip that has not started. Its stops go back to dispatch. */
export async function cancelTrip(id: string): Promise<void> {
  if (!API_DEMO_MODE) {
    await requestApi(at('/admin/trips', id, '/cancel'), 'POST');
    return;
  }
  demoRecord(mockDb.trips, (t) => t.id === id, 'Trip').status = 'CANCELLED';
}

/** Marks a returned trip as checked and finished. */
export async function closeTrip(id: string): Promise<void> {
  if (!API_DEMO_MODE) {
    await requestApi(at('/trips', id, '/close'), 'POST');
    return;
  }
  demoRecord(mockDb.trips, (t) => t.id === id, 'Trip').status = 'CLOSED';
}

/** Records an arrival for a driver whose phone has no usable GPS. */
export async function confirmArrival({ tripId, stop, reason }: { tripId: string; stop: TripStop; reason: string }): Promise<void> {
  if (!API_DEMO_MODE) {
    await requestApi(at('/trips', tripId, `/stops/${encodeURIComponent(stop.id)}/arrive`), 'POST', {
      lat: stop.location?.lat ?? 0, lng: stop.location?.lng ?? 0, admin_override: true, override_reason: reason,
    });
    return;
  }
  const saved = demoRecord(mockDb.trips, (t) => t.id === tripId, 'Trip').stops.find((item) => item.id === stop.id);
  if (saved) Object.assign(saved, { status: 'ARRIVED', arrived_at: new Date().toISOString() });
}

/** Sends every stop the driver has not finished back to dispatch, so another driver can take them. */
export async function releaseRemainingStops({ id, stops }: Pick<Trip, 'id' | 'stops'>): Promise<void> {
  const reason = 'Moved to another trip by the operations team';
  for (const stop of stops.filter(({ status }) => status !== 'COMPLETED' && status !== 'SKIPPED')) {
    if (!API_DEMO_MODE) {
      await requestApi(at('/trips', id, `/stops/${encodeURIComponent(stop.id)}/skip`), 'POST', { reason });
    } else {
      const saved = demoRecord(mockDb.trips, (t) => t.id === id, 'Trip').stops.find((item) => item.id === stop.id);
      if (saved) Object.assign(saved, { status: 'SKIPPED', skipped_reason: reason });
    }
  }
}

// ==================== MONEY ====================

export interface Receivables {
  buckets: Record<'0_7' | '8_15' | '16_30' | 'over_30', number>; // paise
  total: number;
  count: number;
}

export async function getReceivables(): Promise<Receivables> {
  if (!API_DEMO_MODE) return requestApi('/admin/receivables');
  await delay(120);
  const total = mockDb.buyers.reduce((sum, buyer) => sum + (buyer.credit_due ?? 0), 0);
  return { buckets: { '0_7': total, '8_15': 0, '16_30': 0, over_30: 0 }, total, count: mockDb.buyers.length };
}

/** Money to give back to a buyer, after a cancellation or produce that was not accepted. */
export interface Refund {
  id: string;
  order_id: string;
  amount: number; // paise
  created_at: string;
  buyer_name: string;
  buyer_phone: string | null;
  order_status: string;
  paid_with: string | null; // reference of the buyer's own payment
  sent: boolean;
  reference: string | null;
}

export async function getRefunds(): Promise<Refund[]> {
  return API_DEMO_MODE ? [] : list('/admin/refunds');
}

/** Records a refund already sent by bank or UPI. */
export async function markRefundSent(id: string, reference: string): Promise<void> {
  if (!API_DEMO_MODE) await requestApi(at('/admin/refunds', id, '/mark-sent'), 'POST', { reference });
}

/** Works out what each farmer is owed for one collection day. */
export async function calculateSettlements(day: string): Promise<{ total: number }> {
  if (!API_DEMO_MODE) return requestApi(`/admin/settlements/calculate?settle_date=${encodeURIComponent(day)}`, 'POST');
  await delay(200);
  return { total: mockDb.settlements.length };
}

/** Records a payout already sent by bank or UPI. */
export async function markSettlementPaid(id: string, reference: string): Promise<void> {
  if (!API_DEMO_MODE) {
    await requestApi(at('/admin/settlements', id, '/mark-paid'), 'POST', { reference });
    return;
  }
  const settlement: FarmerSettlement = demoRecord(mockDb.settlements, (s) => s.id === id, 'Settlement');
  settlement.status = 'PAID';
  settlement.paid_at = new Date().toISOString();
  settlement.utr = reference;
}

// ==================== OVERVIEW, ALERTS & RULES ====================

export interface AdminOverview {
  active_orders: number;
  active_trips: number;
  hubs_count: number;
  orders_today: number;
  order_value_today: number; // paise
  kg_collected_today: number;
  on_time_pct: number | null; // null until there are deliveries to measure
  deliveries_measured: number;
  wastage_pct: number | null; // null until there are hub weigh-ins
}

export async function getAdminOverview(): Promise<AdminOverview> {
  if (!API_DEMO_MODE) return requestApi('/admin/overview');
  await delay(120);
  const live = mockDb.orders.filter((o) => o.status !== 'CANCELLED');
  return {
    active_orders: live.filter((o) => o.status !== 'DELIVERED').length,
    active_trips: mockDb.trips.filter((t) => ['ASSIGNED', 'ACKNOWLEDGED', 'STARTED'].includes(t.status)).length,
    hubs_count: mockDb.hubs.length,
    orders_today: live.length,
    order_value_today: live.reduce((sum, o) => sum + o.total, 0),
    kg_collected_today: mockDb.trips
      .filter((t) => t.type === 'FIRST_MILE')
      .reduce((sum, t) => sum + (t.total_actual_kg ?? 0), 0),
    on_time_pct: null,
    deliveries_measured: 0,
    wastage_pct: null,
  };
}

export async function getAlerts(): Promise<AlertItem[]> {
  if (!API_DEMO_MODE) return list('/admin/alerts');
  await delay(120);
  return [...mockDb.alerts];
}

export interface BusinessSettings {
  listing_cutoff_time: string;
  order_cutoff_time: string;
  default_farmer_threshold_kg: number;
  min_route_payload_kg: number;
  variance_tolerance_pct: number;
  farmer_wait_minutes: number;
  arrival_geofence_m: number;
  commission_pct: number;
  logistics_share_pct: number;
  delivery_fee_per_kg: number; // rupees
  bulk_from_kg: number;
  bulk_fee_per_kg: number; // rupees
  large_from_kg: number;
  large_fee_per_kg: number; // rupees
  payment_upi_id: string;
}

let demoSettings: BusinessSettings = {
  listing_cutoff_time: '18:00',
  order_cutoff_time: '20:00',
  default_farmer_threshold_kg: 20,
  min_route_payload_kg: 150,
  variance_tolerance_pct: 2,
  farmer_wait_minutes: 10,
  arrival_geofence_m: 150,
  commission_pct: 0,
  logistics_share_pct: 0,
  delivery_fee_per_kg: 9,
  bulk_from_kg: 100,
  bulk_fee_per_kg: 8,
  large_from_kg: 250,
  large_fee_per_kg: 7,
  payment_upi_id: 'demo@upi',
};

export async function getSettings(): Promise<BusinessSettings> {
  if (!API_DEMO_MODE) return (await requestApi<{ settings: BusinessSettings }>('/admin/settings')).settings;
  await delay(120);
  return demoSettings;
}

/** Who pays what. Public, so the landing page can show it. */
export async function getFees(): Promise<Fees> {
  if (!API_DEMO_MODE) return requestApi('/fees');
  const { delivery_fee_per_kg, bulk_from_kg, bulk_fee_per_kg, large_from_kg, large_fee_per_kg, commission_pct, logistics_share_pct } = demoSettings;
  return {
    steps: [
      { from_kg: 0, per_kg: delivery_fee_per_kg * 100 },
      { from_kg: bulk_from_kg, per_kg: bulk_fee_per_kg * 100 },
      { from_kg: large_from_kg, per_kg: large_fee_per_kg * 100 },
    ],
    farmer_share_pct: 100 - commission_pct - logistics_share_pct,
  };
}

/** When farmers and kitchens have to be done for the next day. Public, like the fees. */
export async function getClosingTimes(): Promise<ClosingTimes> {
  if (!API_DEMO_MODE) return requestApi('/closing-times');
  return { listing: demoSettings.listing_cutoff_time, order: demoSettings.order_cutoff_time };
}

export async function updateSettings(changes: Partial<BusinessSettings>): Promise<BusinessSettings> {
  if (!API_DEMO_MODE) {
    return (await requestApi<{ settings: BusinessSettings }>('/admin/settings', 'PUT', { settings: changes })).settings;
  }
  demoSettings = { ...demoSettings, ...changes };
  return demoSettings;
}
