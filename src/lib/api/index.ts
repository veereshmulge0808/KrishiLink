import { mockDb } from './mock/db';
import { delay, ApiError, API_DEMO_MODE, requestApi } from './client';
import { currentPosition } from '../currentPosition';
import { getIstDateString, parseTimestamp } from '../format';
import { getMyBuyerProfile } from './accounts';
import { getFees } from './admin';
import { feeFor } from '../fees';
import { offlineQueue } from '../offlineQueue';
import { unitPrice } from '../orderText';
import { mockRealtime } from '../realtime/mockRealtime';
import { calculateDistanceKm } from '../geo';
import {
  Crop,
  Order,
  FarmerListing,
  MarketplaceListing,
  Trip,
  TripStop,
  Vehicle,
  Hub,
  StockStatus,
  TransferRequest,
  MLPriceForecast,
  FarmerSettlement,
} from '../../types';

export * from './accounts';
export * from './admin';

type Thresholds = {
  default_min_kg: number;
  per_crop: { crop_id: string; min_kg: number }[];
};

type CatalogCrop = Omit<Crop, 'name_kn' | 'category' | 'shelf_life_days' | 'price'> & {
  name_kn: string | null;
  category: string | null;
  shelf_life_hours: number | null;
  price: Crop['price'] | null;
  latest_price?: Crop['price'] | null;
  hub_available_kg?: number;
  farmer_available_kg?: number;
  farmer_listing_count?: number;
  farmer_villages?: string[];
  next_ready_by?: string | null;
  latest_listing_at?: string | null;
};

const cropCategories: readonly Crop['category'][] = ['leafy', 'roots', 'fruit_veg', 'gourds', 'herbs'];

function normalizeCategory(category: string | null | undefined): Crop['category'] {
  const normalized = category === 'root' ? 'roots' : (category || 'fruit_veg').toLowerCase();
  return cropCategories.includes(normalized as Crop['category'])
    ? (normalized as Crop['category'])
    : 'fruit_veg';
}

function toCrop(row: CatalogCrop): Crop {
  const { name_kn, category, shelf_life_hours, price, latest_price, ...crop } = row;
  const effectivePrice = price ?? latest_price ?? null;
  const hasLivePrice = price !== null;
  const priceIsIndicative = !hasLivePrice && latest_price != null;

  return {
    ...crop,
    name_kn: name_kn || row.name_en,
    category: normalizeCategory(category),
    shelf_life_days: Math.max(1, Math.round(((shelf_life_hours ?? 72) / 24) * 10) / 10),
    price: effectivePrice ?? {
      low: 0,
      high: 0,
      currency: 'INR_PAISE_PER_KG',
      date: getIstDateString(),
    },
    has_live_price: hasLivePrice,
    price_is_indicative: priceIsIndicative,
    hub_available_kg: crop.hub_available_kg ?? 0,
    farmer_available_kg: crop.farmer_available_kg ?? 0,
    farmer_listing_count: crop.farmer_listing_count ?? 0,
    farmer_villages: crop.farmer_villages ?? [],
    next_ready_by: crop.next_ready_by ?? null,
    latest_listing_at: crop.latest_listing_at ?? null,
  };
}

type HubResponse = Omit<Hub, 'location' | 'address' | 'capacity_kg'> & {
  lat: number | null;
  lng: number | null;
  address: string | null;
  capacity_kg: number | null;
};

function toHub({ lat, lng, address, capacity_kg, ...hub }: HubResponse): Hub {
  if (lat == null || lng == null) {
    throw new ApiError('HUB_DETAILS_UNAVAILABLE', `${hub.name} has no map location. Add one in the hub's details.`);
  }
  return { ...hub, location: { lat, lng }, address: address ?? '', capacity_kg: capacity_kg ?? 0 };
}

type ListingResponse = Omit<FarmerListing, 'ready_by' | 'min_kg_applied'> & {
  ready_by: string | null;
  min_kg_applied: number | null;
};

const farmTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true,
});

function formatFarmClock(raw: string | null | undefined): string {
  if (!raw) return '';
  const date = parseTimestamp(raw);
  if (Number.isNaN(date.getTime())) return '';
  return farmTime.format(date);
}

function toListing(row: ListingResponse, crop?: Crop): FarmerListing {
  return {
    ...row,
    ready_by: formatFarmClock(row.ready_by),
    ready_by_iso: row.ready_by,
    min_kg_applied: row.min_kg_applied ?? 20,
    crop,
  };
}

function listingSchedule(readyBy?: string, listingDate?: string) {
  const date = listingDate || getIstDateString(1);
  if (!readyBy || !readyBy.trim()) {
    return { listing_date: date, ready_by: undefined as string | undefined };
  }
  const trimmed = readyBy.trim();
  let hour24: number;
  let minute: string;

  const clock12 = /^(0?[1-9]|1[0-2]):([0-5]\d)\s*(AM|PM)$/i.exec(trimmed);
  const clock24 = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(trimmed);
  if (clock12) {
    hour24 = (Number(clock12[1]) % 12) + (clock12[3].toUpperCase() === 'PM' ? 12 : 0);
    minute = clock12[2];
  } else if (clock24) {
    hour24 = Number(clock24[1]);
    minute = clock24[2];
  } else {
    throw new ApiError('INVALID_READY_TIME', 'Enter a ready time such as 06:00 AM or 06:30');
  }

  const readyTime = new Date(`${date}T${String(hour24).padStart(2, '0')}:${minute}:00+05:30`);
  if (Number.isNaN(readyTime.getTime())) throw new ApiError('INVALID_LISTING_DATE', 'Enter a valid listing date');
  return { listing_date: date, ready_by: readyTime.toISOString() };
}

function tripAction(id: string, action: string) {
  return requestApi<{ status: string }>(`/trips/${encodeURIComponent(id)}/${action}`, 'POST');
}

type SettlementResponse = Omit<FarmerSettlement, 'status' | 'farmer_name' | 'paid_at' | 'utr' | 'upi_id'> & {
  status: 'DRAFT' | 'APPROVED' | 'PAID';
  farmer_name: string | null;
  paid_at: string | null;
  utr: string | null;
  upi_id: string | null;
};

function toSettlement({ status, farmer_name, paid_at, utr, upi_id, ...settlement }: SettlementResponse): FarmerSettlement {
  return {
    ...settlement,
    farmer_name: farmer_name ?? '',
    paid_at: paid_at ?? undefined,
    utr: utr ?? undefined,
    upi_id: upi_id ?? undefined,
    status: status === 'DRAFT' ? 'DUE' : status,
  };
}

async function getSettlementStatements(path: string): Promise<FarmerSettlement[]> {
  const { items } = await requestApi<{ items: SettlementResponse[] }>(path);
  return items.map(toSettlement);
}

const stopPath = (tripId: string, stopId: string, action: string) =>
  `/trips/${encodeURIComponent(tripId)}/stops/${encodeURIComponent(stopId)}/${action}`;

// ==================== 1. CATALOG & CROPS ====================

export async function getCrops(params?: {
  query?: string;
  category?: string;
  organic?: boolean;
  has_farmer_supply?: boolean;
}): Promise<Crop[]> {
  if (!API_DEMO_MODE) {
    const query = new URLSearchParams();
    if (params?.query) query.set('query', params.query);
    if (params?.category && params.category !== 'all') query.set('category', params.category);
    if (params?.organic !== undefined) query.set('organic', String(params.organic));
    if (params?.has_farmer_supply !== undefined) query.set('has_farmer_supply', String(params.has_farmer_supply));
    const qs = query.toString();
    const { items } = await requestApi<{ items: CatalogCrop[] }>(`/crops${qs ? `?${qs}` : ''}`);
    return items.map(toCrop);
  }
  await delay(180);
  let list = [...mockDb.crops];
  if (params?.query) {
    const q = params.query.toLowerCase();
    list = list.filter(
      (c) =>
        c.name_en.toLowerCase().includes(q) ||
        c.name_kn.toLowerCase().includes(q)
    );
  }
  if (params?.category && params.category !== 'all') {
    list = list.filter((c) => c.category === params.category);
  }
  if (params?.organic !== undefined) {
    list = list.filter((c) => !!c.is_organic === params.organic);
  }
  return list.map((c) => {
    const active = mockDb.listings.filter((l) => l.crop_id === c.id && (l.status === 'ELIGIBLE' || l.status === 'SCHEDULED'));
    return {
      ...c,
      has_live_price: true,
      price_is_indicative: false,
      farmer_available_kg: active.reduce((s, l) => s + l.est_kg, 0),
      farmer_listing_count: active.length,
    };
  });
}

export async function createCrop(data: {
  name_en: string;
  name_kn?: string;
  category?: Crop['category'];
  is_organic?: boolean;
  unit?: string;
  shelf_life_hours?: number;
  min_order_kg?: number;
  default_min_kg?: number;
  price_low?: number;
  price_high?: number;
}): Promise<Crop> {
  if (!API_DEMO_MODE) {
    const row = await requestApi<CatalogCrop>('/crops', 'POST', data);
    return toCrop(row);
  }
  await delay(250);
  const newCrop: Crop = {
    id: 'c_' + data.name_en.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
    name_en: data.name_en.trim(),
    name_kn: data.name_kn?.trim() || data.name_en.trim(),
    category: data.category || 'fruit_veg',
    is_organic: !!data.is_organic,
    unit: data.unit || 'kg',
    min_order_kg: data.min_order_kg || 5,
    shelf_life_days: Math.max(1, Math.round((data.shelf_life_hours ?? 72) / 24)),
    price: {
      low: Math.round((data.price_low ?? 25) * 100),
      high: Math.round((data.price_high ?? 35) * 100),
      currency: 'INR_PAISE_PER_KG',
      date: getIstDateString(0),
    },
    has_live_price: true,
    availability: 'OUT',
    farmer_available_kg: 0,
    farmer_listing_count: 0,
  };
  mockDb.crops.push(newCrop);
  return newCrop;
}

export async function getCropById(id: string): Promise<Crop> {
  if (!API_DEMO_MODE) {
    const row = await requestApi<CatalogCrop>(`/catalog/crops/${encodeURIComponent(id)}`);
    return toCrop(row);
  }
  await delay(120);
  const crop = mockDb.crops.find((c) => c.id === id);
  if (!crop) throw new ApiError('NOT_FOUND', 'Crop not found');
  return crop;
}

type MarketplaceListingRecord = Omit<MarketplaceListing, 'ready_by' | 'name_kn'> & {
  ready_by: string | null;
  crop_name_kn: string | null;
  category: string | null;
};

function toMarketplaceListing(row: MarketplaceListingRecord): MarketplaceListing {
  return {
    ...row,
    crop_name_kn: row.crop_name_kn || row.crop_name_en,
    category: normalizeCategory(row.category),
    ready_by: formatFarmClock(row.ready_by),
    ready_by_iso: row.ready_by,
  };
}

export async function getMarketplaceListings(params?: {
  crop_id?: string;
  category?: string;
  query?: string;
  organic?: boolean;
}): Promise<MarketplaceListing[]> {
  if (!API_DEMO_MODE) {
    const query = new URLSearchParams();
    if (params?.crop_id) query.set('crop_id', params.crop_id);
    if (params?.category && params.category !== 'all') query.set('category', params.category);
    if (params?.query) query.set('query', params.query);
    if (params?.organic !== undefined) query.set('organic', String(params.organic));
    const qs = query.toString();
    const { items } = await requestApi<{ items: MarketplaceListingRecord[] }>(`/marketplace/listings${qs ? `?${qs}` : ''}`);
    return items.map(toMarketplaceListing);
  }
  await delay(150);
  return mockDb.listings
    .filter((l) => l.status === 'ELIGIBLE' || l.status === 'SCHEDULED')
    .filter((l) => (!params?.crop_id || l.crop_id === params.crop_id))
    .map((l) => {
      const crop = mockDb.crops.find((c) => c.id === l.crop_id);
      const farmer = mockDb.farmers.find((f) => f.user_id === l.farmer_id);
      return {
        id: l.id,
        crop_id: l.crop_id,
        crop_name_en: crop?.name_en || l.crop_name || 'Crop',
        crop_name_kn: crop?.name_kn || l.crop_name || 'Crop',
        category: crop?.category || 'fruit_veg',
        is_organic: !!crop?.is_organic,
        unit: crop?.unit || 'kg',
        est_kg: l.est_kg,
        listing_date: l.listing_date,
        ready_by: l.ready_by,
        status: l.status,
        farmer_name: 'Verified Farmer',
        village: farmer?.village || 'Kolar',
        taluk: farmer?.taluk,
        district: farmer?.district || 'Karnataka',
        price: crop?.price ?? null,
        price_is_indicative: false,
        created_at: l.created_at,
      };
    });
}

export async function getCropMarketplaceListings(cropId: string): Promise<MarketplaceListing[]> {
  if (!API_DEMO_MODE) {
    const { items } = await requestApi<{ items: MarketplaceListingRecord[] }>(
      `/catalog/crops/${encodeURIComponent(cropId)}/listings`,
    );
    return items.map(toMarketplaceListing);
  }
  return getMarketplaceListings({ crop_id: cropId });
}

export async function getTodayPrices(): Promise<{ crop_id: string; price: any }[]> {
  if (!API_DEMO_MODE) {
    const { date, items } = await requestApi<{
      date: string;
      items: Array<{ crop_id: string; low: number; high: number; currency: string }>;
    }>('/prices/today');
    return items.map(({ crop_id, low, high, currency }) => ({ crop_id, price: { low, high, currency, date } }));
  }
  await delay(150);
  return mockDb.crops.map((c) => ({
    crop_id: c.id,
    price: c.price,
  }));
}

// ==================== 2. BUYER ENDPOINTS ====================

type BuyerOrderRecord = Omit<Order, 'payment_upi_id'> & {
  delivery_code?: string | null;
  payment_upi_id?: string | null;
};

function presentBuyerOrder({ delivery_code, payment_upi_id, ...record }: BuyerOrderRecord, crops: Crop[]): Order {
  return {
    ...record,
    delivery_otp: delivery_code ?? undefined,
    payment_upi_id: payment_upi_id ?? undefined,
    items: record.items.map((item) => ({ ...item, crop: crops.find((crop) => crop.id === item.crop_id) })),
  };
}

export async function createOrder(data: {
  delivery_date: string;
  slot: string;
  payment_mode: 'PREPAID' | 'CREDIT' | 'UPI';
  items: { crop_id: string; qty_kg: number }[];
  address?: string;
  buyer_id?: string;
  /** The same key again returns the first order, so a repeated tap cannot order twice */
  key?: string;
}): Promise<Order> {
  if (!API_DEMO_MODE) {
    const crops = await getCrops();
    const record = await requestApi<BuyerOrderRecord>('/orders/checkout', 'POST', {
      slot: data.slot,
      payment_mode: data.payment_mode === 'UPI' ? 'PREPAID' : data.payment_mode,
      items: data.items,
      address: data.address,
    }, { idempotencyKey: data.key });
    return presentBuyerOrder(record, crops);
  }
  await delay(350);

  let totalPaise = 0;
  const processedItems = data.items.map((it) => {
    const crop = mockDb.crops.find((c) => c.id === it.crop_id);
    if (!crop) throw new ApiError('NOT_FOUND', `Crop ${it.crop_id} not found`);

    const lockedPrice = unitPrice(crop);
    totalPaise += lockedPrice * it.qty_kg;

    // Simulate occasional partial fulfillment for French beans
    let note: 'FULL' | 'PARTIAL' = 'FULL';
    let confirmedKg = it.qty_kg;
    let substitutes: string[] | undefined;

    if (crop.id === 'c_beans' && it.qty_kg > 20) {
      note = 'PARTIAL';
      confirmedKg = Math.round(it.qty_kg * 0.7);
      substitutes = ['c_capsicum', 'c_cabbage'];
    }

    return {
      crop_id: it.crop_id,
      qty_kg: it.qty_kg,
      confirmed_kg: confirmedKg,
      price_per_kg_locked: lockedPrice,
      note,
      substitute_suggestions: substitutes,
      crop,
    };
  });

  const buyer = await getMyBuyerProfile();
  const deliveryFee = feeFor((await getFees()).steps, data.items.reduce((sum, item) => sum + item.qty_kg, 0));
  const orderId = 'order_' + Math.floor(100 + Math.random() * 900);
  const newOrder: Order = {
    id: orderId,
    buyer_id: data.buyer_id || 'u_buyer_1',
    delivery_date: data.delivery_date,
    slot: data.slot,
    payment_mode: data.payment_mode,
    payment_status: 'SUCCESS',
    status: 'CONFIRMED',
    items: processedItems,
    subtotal: totalPaise,
    delivery_fee: deliveryFee,
    total: totalPaise + deliveryFee,
    address: data.address || buyer.address || '',
    location: { lat: 12.9116, lng: 77.6389 },
    created_at: new Date().toISOString(),
    delivery_otp: Math.floor(1000 + Math.random() * 9000).toString(),
  };

  mockDb.orders.unshift(newOrder);

  // Broadcast to admin:live
  mockRealtime.broadcast('admin:live', 'alert', {
    id: 'alt_' + Date.now(),
    type: 'NEW_ORDER',
    severity: 'low',
    title: `New bulk order: ${orderId}`,
    message: `${newOrder.items.length} items ordered for tomorrow morning delivery.`,
    timestamp: new Date().toISOString(),
  });

  return newOrder;
}

export async function getOrders(status?: string): Promise<Order[]> {
  if (!API_DEMO_MODE) {
    const query = status ? `?status=${encodeURIComponent(status)}` : '';
    const [result, crops] = await Promise.all([
      requestApi<{ items: BuyerOrderRecord[] }>(`/orders/history${query}`),
      getCrops(),
    ]);
    return result.items.map((order) => presentBuyerOrder(order, crops));
  }
  await delay(180);
  if (status) {
    return mockDb.orders.filter((o) => o.status === status);
  }
  return [...mockDb.orders];
}

export async function getOrderById(id: string): Promise<Order> {
  if (!API_DEMO_MODE) {
    const [order, crops] = await Promise.all([
      requestApi<BuyerOrderRecord>(`/orders/history/${encodeURIComponent(id)}`),
      getCrops(),
    ]);
    return presentBuyerOrder(order, crops);
  }
  await delay(120);
  const order = mockDb.orders.find((o) => o.id === id);
  if (!order) throw new ApiError('NOT_FOUND', 'Order not found');
  return order;
}

export async function cancelOrder(id: string): Promise<{ success: boolean }> {
  if (!API_DEMO_MODE) {
    await requestApi(`/orders/${encodeURIComponent(id)}/cancel`, 'POST');
    return { success: true };
  }
  await delay(200);
  const order = mockDb.orders.find((o) => o.id === id);
  if (!order) throw new ApiError('NOT_FOUND', 'Order not found');
  order.status = 'CANCELLED';
  return { success: true };
}

/** A new code for the buyer to give the driver. The previous code stops working. */
export async function requestDeliveryCode(id: string): Promise<string> {
  if (!API_DEMO_MODE) {
    const { delivery_code } = await requestApi<{ delivery_code: string }>(
      `/orders/${encodeURIComponent(id)}/delivery-code`, 'POST',
    );
    return delivery_code;
  }
  await delay(150);
  const order = mockDb.orders.find((o) => o.id === id);
  if (!order) throw new ApiError('NOT_FOUND', 'Order not found');
  order.delivery_otp ??= String(Math.floor(1000 + Math.random() * 9000));
  return order.delivery_otp;
}

export async function getOrderTracking(id: string) {
  if (!API_DEMO_MODE) {
    return requestApi<{
      order_id: string;
      status: Order['status'];
      driver?: { name?: string; phone?: string; vehicle_no?: string };
      vehicle: (Trip['current_location']) | null;
      destination: TripStop['location'] | null;
      eta_minutes: number | null;
      trip_id?: string;
      route_polyline?: Trip['route_polyline'] | null;
      delivery_otp?: string;
    }>(`/orders/${encodeURIComponent(id)}/tracking`);
  }
  await delay(200);
  const order = mockDb.orders.find((o) => o.id === id);
  if (!order) throw new ApiError('NOT_FOUND', 'Order not found');

  // Find linked trip or default last mile trip
  const trip = mockDb.trips.find((t) => t.id === order.trip_id) || mockDb.trips[2];

  return {
    order_id: order.id,
    status: order.status,
    driver: trip.driver
      ? { name: trip.driver.name, phone: trip.driver.phone, vehicle_no: trip.vehicle?.reg_no }
      : { name: 'Suresh Kumar', phone: '+919876543203', vehicle_no: 'KA 03 D 9012' },
    vehicle: trip.current_location || { lat: 12.915, lng: 77.634, heading: 330, speed_kmh: 24 },
    destination: order.location,
    eta_minutes: trip.eta_minutes || 14,
    route_polyline: trip.route_polyline,
    delivery_otp: order.delivery_otp,
    trip_id: trip.id,
  };
}

export interface RouteAhead {
  line: [lat: number, lng: number][];
  /** "straight" when the road service did not answer */
  source: 'road' | 'straight' | null;
  distance_km: number | null;
}

/** The road ahead of a trip's vehicle. Buyers and farmers get only the part to their own address. */
export async function getTripRoute(tripId: string): Promise<RouteAhead> {
  if (!API_DEMO_MODE) return requestApi(`/trips/${encodeURIComponent(tripId)}/route`);
  const trip = mockDb.trips.find((item) => item.id === tripId);
  return { line: (trip?.route_polyline ?? []).map(({ lat, lng }) => [lat, lng]), source: trip ? 'road' : null, distance_km: null };
}

// ==================== 3. FARMER ENDPOINTS ====================

export async function getFarmerThreshold(farmerId = 'u_farmer_1') {
  if (!API_DEMO_MODE) {
    const result = await requestApi<Thresholds>('/farmers/me/threshold');
    return {
      default_min_kg: result.default_min_kg,
      crop_thresholds: Object.fromEntries(result.per_crop.map(({ crop_id, min_kg }) => [crop_id, min_kg])),
    };
  }
  await delay(120);
  const farmer = mockDb.farmers.find((f) => f.user_id === farmerId);
  return {
    default_min_kg: farmer?.default_min_kg || 30,
    crop_thresholds: farmer?.crop_thresholds || {},
  };
}

export async function updateFarmerThreshold(
  farmerId = 'u_farmer_1',
  data: { default_min_kg: number; per_crop?: Record<string, number> }
) {
  if (!API_DEMO_MODE) {
    const result = await requestApi<{ default_min_kg: number }>('/farmers/me/threshold', 'PUT', {
      default_min_kg: data.default_min_kg,
      per_crop: data.per_crop && Object.entries(data.per_crop).map(([crop_id, min_kg]) => ({ crop_id, min_kg })),
    });
    return { success: true, default_min_kg: result.default_min_kg };
  }
  await delay(250);
  const farmer = mockDb.farmers.find((f) => f.user_id === farmerId);
  if (farmer) {
    farmer.default_min_kg = data.default_min_kg;
    if (data.per_crop) farmer.crop_thresholds = data.per_crop;
  }
  return { success: true, default_min_kg: data.default_min_kg };
}

export async function getFarmerListings(farmerId = 'u_farmer_1'): Promise<FarmerListing[]> {
  if (!API_DEMO_MODE) {
    const [{ items }, crops] = await Promise.all([
      requestApi<{ items: ListingResponse[] }>('/farmers/me/listings'),
      getCrops(),
    ]);
    const cropById = new Map(crops.map((crop) => [crop.id, crop]));
    return items.filter(({ status }) => status !== 'CANCELLED').map((row) => toListing(row, cropById.get(row.crop_id)));
  }
  await delay(180);
  return mockDb.listings.filter((l) => l.farmer_id === farmerId);
}

export async function createFarmerListing(data: {
  farmer_id?: string;
  crop_id: string;
  est_kg: number;
  ready_by: string;
  listing_date?: string;
}): Promise<FarmerListing> {
  if (!API_DEMO_MODE) {
    const schedule = listingSchedule(data.ready_by, data.listing_date);
    const body: Record<string, unknown> = {
      crop_id: data.crop_id,
      est_kg: data.est_kg,
      listing_date: schedule.listing_date,
    };
    if (schedule.ready_by) body.ready_by = schedule.ready_by;
    const row = await requestApi<ListingResponse>('/farmers/me/listings', 'POST', body);
    const crop = await getCropById(data.crop_id).catch(() => undefined);
    return toListing(row, crop);
  }
  await delay(300);
  const farmerId = data.farmer_id || 'u_farmer_1';
  const farmer = mockDb.farmers.find((f) => f.user_id === farmerId);
  const crop = mockDb.crops.find((c) => c.id === data.crop_id);

  const minKg = farmer?.crop_thresholds?.[data.crop_id] || farmer?.default_min_kg || 25;
  const isEligible = data.est_kg >= minKg;

  const newListing: FarmerListing = {
    id: 'list_' + Math.floor(100 + Math.random() * 900),
    farmer_id: farmerId,
    crop_id: data.crop_id,
    est_kg: data.est_kg,
    ready_by: data.ready_by,
    listing_date: data.listing_date || getIstDateString(1),
    status: isEligible ? 'ELIGIBLE' : 'INELIGIBLE',
    min_kg_applied: minKg,
    message_en: isEligible
      ? 'Registered and eligible for morning pickup vehicle.'
      : `Quantity is below your minimum threshold of ${minKg} kg. May be grouped by admin.`,
    message_kn: isEligible
      ? 'ಬೆಳೆ ದಾಖಲಾಗಿದೆ ಮತ್ತು ಬೆಳಗಿನ ಪಿಕಪ್ ವಾಹನಕ್ಕೆ ಅರ್ಹವಾಗಿದೆ.'
      : `ಪ್ರಮಾಣವು ನಿಮ್ಮ ಕನಿಷ್ಠ ಮಿತಿಯಾದ ${minKg} ಕೆಜಿಗಿಂತ ಕಡಿಮೆಯಿದೆ. ಅಡ್ಮಿನ್ ಒಗ್ಗೂಡಿಸಬಹುದು.`,
    cutoff_at: '2026-11-19T18:00:00Z',
    created_at: new Date().toISOString(),
    crop,
  };

  mockDb.listings.unshift(newListing);

  // Broadcast if ineligible alert
  if (!isEligible) {
    mockRealtime.emitNewAlert({
      id: 'alt_' + Date.now(),
      type: 'THRESHOLD_WARNING',
      severity: 'low',
      title: `Sub-threshold listing: ${newListing.id}`,
      title_kn: `ಕನಿಷ್ಠ ಮಿತಿಗಿಂತ ಕಡಿಮೆ ಬೆಳೆ: ${newListing.id}`,
      message: `${crop?.name_en} (${data.est_kg} kg) submitted below ${minKg} kg threshold.`,
      timestamp: new Date().toISOString(),
      entity_id: newListing.id,
      entity_type: 'farmer',
      action_label: 'View in Dispatch',
      action_route: '/admin/dispatch',
    });
  }

  return newListing;
}

export async function updateFarmerListing(
  id: string,
  data: { est_kg: number; ready_by?: string; listing_date?: string },
): Promise<FarmerListing> {
  if (!API_DEMO_MODE) {
    const schedule = data.ready_by ? listingSchedule(data.ready_by, data.listing_date) : undefined;
    const body: Record<string, unknown> = { est_kg: data.est_kg };
    if (schedule?.ready_by) body.ready_by = schedule.ready_by;
    const row = await requestApi<ListingResponse>(`/farmers/me/listings/${encodeURIComponent(id)}`, 'PUT', body);
    const crop = await getCropById(row.crop_id).catch(() => undefined);
    return toListing(row, crop);
  }
  await delay(200);
  const existing = mockDb.listings.find((l) => l.id === id);
  if (!existing) throw new ApiError('NOT_FOUND', 'Listing not found');
  existing.est_kg = data.est_kg;
  if (data.ready_by) existing.ready_by = data.ready_by;
  existing.status = data.est_kg >= existing.min_kg_applied ? 'ELIGIBLE' : 'INELIGIBLE';
  return { ...existing };
}

export async function deleteFarmerListing(id: string): Promise<{ success: boolean }> {
  if (!API_DEMO_MODE) {
    await requestApi(`/farmers/me/listings/${encodeURIComponent(id)}`, 'DELETE');
    return { success: true };
  }
  await delay(180);
  mockDb.listings = mockDb.listings.filter((l) => l.id !== id);
  return { success: true };
}

export interface FarmerPickup {
  status: TripStop['status'];
  trip_id: string;
  trip_status: Trip['status'];
  location: TripStop['location'];
  crop_name: string | null;
  crop_name_kn: string | null;
  expected_kg: number | null;
  stops_before: number; // stops the vehicle still makes before this farm
  driver: { name: string | null; phone: string | null };
  vehicle: { reg_no: string | null; type: string | null };
  driver_location: Trip['current_location'] | null;
  destination_hub: string | null;
  eta: string; // clock time, or empty when no time is planned
}

/** The farmer's next pickup, or null when no vehicle has been assigned. */
export async function getFarmerPickup(farmerId = 'u_farmer_1'): Promise<FarmerPickup | null> {
  if (!API_DEMO_MODE) {
    const pickup = await requestApi<Omit<FarmerPickup, 'eta'> & { eta: string | null } | { status: 'NO_ACTIVE_PICKUP' }>(
      '/farmers/me/pickup',
    );
    return pickup.status === 'NO_ACTIVE_PICKUP' ? null : { ...pickup, eta: formatFarmClock(pickup.eta) };
  }
  await delay(180);
  const trip = mockDb.trips.find((t) => t.stops.some((s) => s.farmer_id === farmerId && s.status !== 'COMPLETED'));
  const stop = trip?.stops.find((s) => s.farmer_id === farmerId);
  if (!trip || !stop) return null;
  return {
    status: stop.status,
    trip_id: trip.id,
    trip_status: trip.status,
    location: stop.location,
    crop_name: null,
    crop_name_kn: null,
    expected_kg: stop.expected_kg,
    stops_before: trip.stops.filter((s) => s.seq < stop.seq && !['COMPLETED', 'SKIPPED'].includes(s.status)).length,
    driver: { name: trip.driver?.name ?? null, phone: trip.driver?.phone ?? null },
    vehicle: { reg_no: trip.vehicle?.reg_no ?? null, type: trip.vehicle?.type ?? null },
    driver_location: trip.current_location ?? null,
    destination_hub: mockDb.hubs.find((h) => h.id === trip.hub_id)?.name ?? null,
    eta: stop.eta,
  };
}

export async function getFarmerPayments(farmerId = 'u_farmer_1'): Promise<FarmerSettlement[]> {
  if (!API_DEMO_MODE) return getSettlementStatements('/farmers/me/settlements');
  await delay(180);
  return mockDb.settlements.filter((s) => s.farmer_id === farmerId);
}

// ==================== 4. DRIVER ENDPOINTS ====================

const FINISHED_TRIPS: Trip['status'][] = ['RETURNED', 'CLOSED', 'CANCELLED'];

/** The signed-in driver's trips: unfinished ones, or finished ones for the history. */
export async function getDriverTrips(active = true): Promise<Trip[]> {
  if (!API_DEMO_MODE) {
    return (await requestApi<TripRecord[]>(`/driver/me/trips?active=${active}`)).map(presentTrip);
  }
  await delay(200);
  return mockDb.trips.filter((t) => t.driver_id === 'u_driver_1' && FINISHED_TRIPS.includes(t.status) !== active);
}

export async function getDriverTripById(id: string): Promise<Trip> {
  if (!API_DEMO_MODE) return presentTrip(await requestApi<TripRecord>(`/driver/me/trips/${encodeURIComponent(id)}`));
  await delay(150);
  const trip = mockDb.trips.find((t) => t.id === id);
  if (!trip) throw new ApiError('NOT_FOUND', 'Trip not found');
  return trip;
}

type TripRecord = Pick<Trip, 'id' | 'type' | 'status' | 'driver_id' | 'vehicle_id' | 'vehicle' | 'driver'> & {
  origin_hub_id?: string | null;
  dest_hub_id?: string | null;
  created_at: string;
  planned_start?: string | null;
  started_at?: string | null;
  ended_at?: string | null;
  origin?: { name: string } | null;
  destination?: { name: string } | null;
  current_location?: Trip['current_location'] | null;
  hub_receipts?: { kg_hub: number }[];
  farmer_wait_minutes?: number;
  stops: (Omit<TripStop, 'name' | 'address' | 'eta' | 'expected_kg'> & {
    name: string | null;
    address: string | null;
    eta: string | null;
    expected_kg: number | null;
    buyer_order_id?: string | null;
    skip_reason?: string | null;
  })[];
};

const istDay = (timestamp: string) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' })
    .format(parseTimestamp(timestamp));

function presentTrip(record: TripRecord): Trip {
  const stops = record.stops.map((stop, index): TripStop => ({
    ...stop,
    trip_id: record.id,
    seq: index + 1,
    name: stop.name || 'Name not recorded',
    address: stop.address ?? '',
    eta: formatFarmClock(stop.eta),
    expected_kg: stop.expected_kg ?? 0,
    order_id: stop.buyer_order_id ?? undefined,
    skipped_reason: stop.skip_reason ?? undefined,
  }));
  const collected = stops.flatMap((stop) => stop.receipt_lines ?? []).reduce((sum, line) => sum + line.kg_received, 0);
  const weighed = record.hub_receipts?.length
    ? record.hub_receipts.reduce((sum, row) => sum + row.kg_hub, 0)
    : undefined;
  return {
    ...record,
    stops,
    hub_id: record.dest_hub_id ?? record.origin_hub_id ?? '',
    date: istDay(record.planned_start ?? record.created_at),
    start_time: record.started_at ?? undefined,
    end_time: record.ended_at ?? undefined,
    current_location: record.current_location ?? undefined,
    origin_name: record.origin?.name,
    destination_name: record.destination?.name,
    total_planned_kg: stops.reduce((sum, stop) => sum + stop.expected_kg, 0),
    total_actual_kg: collected,
    hub_weighed_kg: weighed,
    variance_percent: weighed != null && collected > 0
      ? Math.round(((weighed - collected) / collected) * 1000) / 10
      : undefined,
    route_polyline: [],
  };
}

export async function acknowledgeTrip(id: string): Promise<{ status: string }> {
  if (!API_DEMO_MODE) {
    return tripAction(id, 'acknowledge');
  }
  await delay(200);
  const trip = mockDb.trips.find((t) => t.id === id);
  if (!trip) throw new ApiError('NOT_FOUND', 'Trip not found');
  trip.status = 'ACKNOWLEDGED';
  mockRealtime.broadcast(`trip:${id}`, 'status', { status: 'ACKNOWLEDGED' });
  return { status: 'ACKNOWLEDGED' };
}

export async function startTrip(id: string): Promise<{ status: string }> {
  if (!API_DEMO_MODE) {
    return tripAction(id, 'start');
  }
  await delay(250);
  const trip = mockDb.trips.find((t) => t.id === id);
  if (!trip) throw new ApiError('NOT_FOUND', 'Trip not found');
  trip.status = 'STARTED';
  mockRealtime.broadcast(`trip:${id}`, 'status', { status: 'STARTED' });
  mockRealtime.broadcast('admin:live', 'trip_status', { trip_id: id, status: 'STARTED' });
  return { status: 'STARTED' };
}

export async function arriveAtStop(
  tripId: string,
  stopId: string,
): Promise<{ stop_status: string }> {
  if (!API_DEMO_MODE) {
    const coords = await currentPosition();
    await offlineQueue.send('Arrival', stopPath(tripId, stopId, 'arrive'), coords, { id: stopId, status: 'ARRIVED' });
    return { stop_status: 'ARRIVED' };
  }
  await delay(200);
  const trip = mockDb.trips.find((t) => t.id === tripId);
  const stop = trip?.stops.find((s) => s.id === stopId);
  if (stop) {
    stop.status = 'ARRIVED';
    stop.arrived_at = new Date().toISOString();
  }
  return { stop_status: 'ARRIVED' };
}

export async function submitPickupReceipt(
  tripId: string,
  stopId: string,
  data: { lines: any[]; farmer_confirmation: { method: string }; client_event_id?: string }
) {
  if (!API_DEMO_MODE) {
    if (data.lines.length !== 1 || !data.client_event_id || data.farmer_confirmation.method !== 'TAP') {
      throw new ApiError('RECEIPT_EVIDENCE_REQUIRED', 'Record the measured grade and farmer confirmation for the assigned crop');
    }
    const { crop_id, kg_received, grade } = data.lines[0];
    const label = `Pickup of ${kg_received} kg`;
    await offlineQueue.send(label, stopPath(tripId, stopId, 'receipt'), {
      crop_id, kg_received, grade, farmer_confirmed: true, client_event_id: data.client_event_id,
    });
    await offlineQueue.send(label, stopPath(tripId, stopId, 'complete-pickup'), undefined, { id: stopId, status: 'COMPLETED' });
    return { success: true, stop_status: 'COMPLETED' };
  }
  await delay(350);
  const trip = mockDb.trips.find((t) => t.id === tripId);
  const stop = trip?.stops.find((s) => s.id === stopId);
  if (stop) {
    stop.status = 'COMPLETED';
    stop.completed_at = new Date().toISOString();
    stop.farmer_confirmed = true;
    stop.receipt_lines = data.lines;
    const totalActual = data.lines.reduce((s: number, l: any) => s + Number(l.kg_received || 0), 0);
    stop.actual_kg = totalActual;

    // Advance next stop to EN_ROUTE
    const nextStop = trip?.stops.find((s) => s.seq === stop.seq + 1);
    if (nextStop) nextStop.status = 'EN_ROUTE';
  }

  mockRealtime.broadcast(`trip:${tripId}`, 'status', { stop_id: stopId, status: 'COMPLETED' });
  return { success: true, stop_status: 'COMPLETED' };
}

export async function submitDelivery(
  tripId: string,
  stopId: string,
  data: { otp: string; items: { crop_id: string; received_kg: number; rejected_kg: number; reason?: string }[] }
) {
  if (!API_DEMO_MODE) {
    // Not saved for later: the buyer is waiting, and only the server can check the code.
    await requestApi(stopPath(tripId, stopId, 'deliver'), 'POST', data);
    return { success: true, stop_status: 'COMPLETED' };
  }
  await delay(300);
  const trip = mockDb.trips.find((t) => t.id === tripId);
  const stop = trip?.stops.find((s) => s.id === stopId);
  if (stop) {
    stop.status = 'COMPLETED';
    stop.buyer_confirmed = true;
    stop.completed_at = new Date().toISOString();
  }
  return { success: true, stop_status: 'COMPLETED' };
}

export async function skipStop(tripId: string, stopId: string, data: { reason: string }) {
  if (!API_DEMO_MODE) {
    await offlineQueue.send('Skipped stop', stopPath(tripId, stopId, 'skip'), data, { id: stopId, status: 'SKIPPED' });
    return { success: true, stop_status: 'SKIPPED' };
  }
  await delay(200);
  const trip = mockDb.trips.find((t) => t.id === tripId);
  const stop = trip?.stops.find((s) => s.id === stopId);
  if (stop) {
    stop.status = 'SKIPPED';
    stop.skipped_reason = data.reason;
  }
  return { success: true, stop_status: 'SKIPPED' };
}

export async function reachedHub(tripId: string) {
  if (!API_DEMO_MODE) {
    return tripAction(tripId, 'reached-hub');
  }
  await delay(250);
  const trip = mockDb.trips.find((t) => t.id === tripId);
  if (trip) {
    trip.status = 'AT_HUB';
  }
  mockRealtime.broadcast(`trip:${tripId}`, 'status', { status: 'AT_HUB' });
  mockRealtime.broadcast('admin:live', 'trip_status', { trip_id: tripId, status: 'AT_HUB' });
  return { status: 'AT_HUB' };
}

export async function returnTrip(tripId: string) {
  if (!API_DEMO_MODE) {
    return tripAction(tripId, 'return');
  }
  await delay(250);
  const trip = mockDb.trips.find((t) => t.id === tripId);
  if (trip) {
    trip.status = 'RETURNED';
  }
  mockRealtime.broadcast(`trip:${tripId}`, 'status', { status: 'RETURNED' });
  mockRealtime.broadcast('admin:live', 'trip_status', { trip_id: tripId, status: 'RETURNED' });
  return { status: 'RETURNED' };
}

// ==================== 5. HUBS & STOCK MATRIX ====================

export async function getHubs(): Promise<Hub[]> {
  if (!API_DEMO_MODE) {
    const { items } = await requestApi<{ items: HubResponse[] }>('/hubs');
    return items.map(toHub);
  }
  await delay(150);
  return [...mockDb.hubs];
}

export async function getHubById(id: string): Promise<Hub> {
  if (!API_DEMO_MODE) return toHub(await requestApi<HubResponse>(`/hubs/${encodeURIComponent(id)}`));
  await delay(120);
  const hub = mockDb.hubs.find((h) => h.id === id);
  if (!hub) throw new ApiError('NOT_FOUND', 'Hub not found');
  return hub;
}

export async function getStockMatrix() {
  if (!API_DEMO_MODE) {
    type StockCell = {
      crop_id: string;
      status: StockStatus;
      suggested: StockStatus;
      set_by: string | null;
      set_at: string | null;
      exact_kg: number;
    };
    const [grid, hubs, crops] = await Promise.all([
      requestApi<{ hubs: { id: string; cells: StockCell[] }[] }>('/hubs/stock-matrix'),
      getHubs(),
      getCrops(),
    ]);
    const matrix = Object.fromEntries(grid.hubs.map(({ id, cells }) => [
      id,
      Object.fromEntries(cells.map(({ crop_id, set_by, set_at, ...cell }) => [
        crop_id,
        { ...cell, set_by: set_by ?? '', set_at: set_at ?? '' },
      ])),
    ]));
    return { hubs: hubs.filter(({ id }) => matrix[id] !== undefined), crops, matrix };
  }
  await delay(200);
  return {
    hubs: mockDb.hubs,
    crops: mockDb.crops,
    matrix: mockDb.stockMatrix,
  };
}

export async function updateStockStatus(
  hubId: string,
  cropId: string,
  status: StockStatus,
  setterName = 'Admin'
) {
  if (!API_DEMO_MODE) {
    return requestApi<{ status: StockStatus; set_by: string; set_at: string }>(
      `/hubs/${encodeURIComponent(hubId)}/stock-status/${encodeURIComponent(cropId)}`,
      'PUT',
      { status },
    );
  }
  await delay(200);
  if (!mockDb.stockMatrix[hubId]) mockDb.stockMatrix[hubId] = {};
  mockDb.stockMatrix[hubId][cropId] = {
    ...mockDb.stockMatrix[hubId][cropId],
    status,
    set_by: setterName,
    set_at: new Date().toISOString(),
  };

  mockRealtime.emitStockStatusChange(hubId, cropId, status);
  return mockDb.stockMatrix[hubId][cropId];
}

// ==================== 6. TRANSFERS ====================

export async function getTransfers(status?: string): Promise<TransferRequest[]> {
  if (!API_DEMO_MODE) {
    const query = status ? `?status=${encodeURIComponent(status)}` : '';
    const [result, present] = await Promise.all([
      requestApi<{ items: TransferRecord[] }>(`/transfers${query}`),
      transferPresenter(),
    ]);
    return result.items.map(present);
  }
  await delay(180);
  if (status) return mockDb.transfers.filter((t) => t.status === status);
  return [...mockDb.transfers];
}

type TransferRecord = Omit<TransferRequest, 'distance_km' | 'eta_hours' | 'trip_id'> & {
  trip_id: string | null;
};

async function transferPresenter() {
  const [hubs, crops] = await Promise.all([getHubs(), getCrops()]);
  return (record: TransferRecord): TransferRequest => {
    const from_hub = hubs.find(({ id }) => id === record.from_hub_id);
    const to_hub = hubs.find(({ id }) => id === record.to_hub_id);
    if (!from_hub || !to_hub) {
      throw new ApiError('TRANSFER_HUB_DETAILS_UNAVAILABLE', 'The transfer is missing hub location data');
    }
    const distance = calculateDistanceKm(from_hub.location, to_hub.location);
    return {
      ...record,
      trip_id: record.trip_id ?? undefined,
      from_hub,
      to_hub,
      crop: crops.find(({ id }) => id === record.crop_id),
      distance_km: Math.round(distance * 10) / 10,
      eta_hours: Math.round(distance / 35 * 10) / 10,
    };
  };
}

/** The other hubs that have enough of a crop, and how much is in their store by weight */
export async function getDonorHubs(hubId: string, cropId: string): Promise<{ hub_id: string; kg: number }[]> {
  if (!API_DEMO_MODE) {
    const query = new URLSearchParams({ hub_id: hubId, crop_id: cropId });
    return (await requestApi<{ items: { hub_id: string; kg: number }[] }>(`/transfers/donors?${query}`)).items;
  }
  await delay(120);
  return mockDb.hubs
    .filter(({ id }) => id !== hubId && mockDb.stockMatrix[id]?.[cropId]?.status === 'SUFFICIENT')
    .map(({ id }) => ({ hub_id: id, kg: mockDb.stockMatrix[id][cropId].exact_kg ?? 0 }));
}

export async function createTransfer(data: {
  from_hub_id: string;
  to_hub_id: string;
  crop_id: string;
  requested_kg: number;
  urgency?: 'LOW' | 'NORMAL' | 'HIGH' | 'CRITICAL';
}): Promise<TransferRequest> {
  if (!API_DEMO_MODE) {
    const present = await transferPresenter();
    return present(await requestApi<TransferRecord>('/transfers', 'POST', data));
  }
  await delay(300);
  const fromHub = mockDb.hubs.find((h) => h.id === data.from_hub_id);
  const toHub = mockDb.hubs.find((h) => h.id === data.to_hub_id);
  const crop = mockDb.crops.find((c) => c.id === data.crop_id);

  const newTransfer: TransferRequest = {
    id: 'tr_' + Math.floor(100 + Math.random() * 900),
    from_hub_id: data.from_hub_id,
    to_hub_id: data.to_hub_id,
    crop_id: data.crop_id,
    requested_kg: data.requested_kg,
    status: 'REQUESTED',
    urgency: data.urgency || 'HIGH',
    created_at: new Date().toISOString(),
    distance_km: 55,
    eta_hours: 1.8,
    from_hub: fromHub,
    to_hub: toHub,
    crop,
  };

  mockDb.transfers.unshift(newTransfer);

  mockRealtime.broadcast('admin:live', 'transfer', newTransfer);
  return newTransfer;
}

export async function updateTransferStatus(id: string, status: any) {
  if (!API_DEMO_MODE) {
    const action = status === 'APPROVED' ? 'approve' : status === 'REJECTED' ? 'reject' : null;
    if (!action) throw new ApiError('TRANSFER_EVIDENCE_REQUIRED', 'Dispatch requires an assigned trip and receiving requires a measured weight');
    const present = await transferPresenter();
    return present(await requestApi<TransferRecord>(`/transfers/${encodeURIComponent(id)}/${action}`, 'POST'));
  }
  await delay(200);
  const tr = mockDb.transfers.find((t) => t.id === id);
  if (tr) {
    tr.status = status;
    if (status === 'APPROVED') tr.approved_at = new Date().toISOString();
  }
  return tr;
}

// ==================== 7. ADMIN DISPATCH & FLEET ====================

function withDemoFarmer(listing: FarmerListing): FarmerListing {
  const farmer = mockDb.farmers.find((f) => f.user_id === listing.farmer_id);
  return {
    ...listing,
    farmer_name: mockDb.users.find((u) => u.id === listing.farmer_id)?.name,
    village: farmer?.village,
    location: farmer?.location ?? null,
    nearest_hub_id: farmer?.nearest_hub_id,
  };
}

export async function getDispatchPool() {
  if (!API_DEMO_MODE) {
    const [pool, crops, transfers] = await Promise.all([
      requestApi<{ pending_pickups: ListingResponse[]; pending_deliveries: Order[] }>('/admin/dispatch/pool?upcoming=true'),
      getCrops(),
      getTransfers(),
    ]);
    const listings = pool.pending_pickups.map((item) => toListing(item, crops.find((crop) => crop.id === item.crop_id)));
    return {
      farmer_pickups: listings.filter((item) => item.status === 'ELIGIBLE'),
      ineligible_pickups: listings.filter((item) => item.status === 'INELIGIBLE'),
      // Orders still waiting for payment and allocation cannot be dispatched yet
      buyer_deliveries: pool.pending_deliveries.filter((order) => order.status === 'CONFIRMED'),
      unallocated_orders: pool.pending_deliveries.filter((order) => order.status === 'PLACED').length,
      pending_transfers: transfers.filter((row) => row.status === 'APPROVED' || row.status === 'REQUESTED'),
    };
  }
  await delay(220);
  return {
    farmer_pickups: mockDb.listings.filter((l) => l.status === 'ELIGIBLE').map(withDemoFarmer),
    ineligible_pickups: mockDb.listings.filter((l) => l.status === 'INELIGIBLE').map(withDemoFarmer),
    buyer_deliveries: mockDb.orders.filter((o) => o.status === 'CONFIRMED').map((order) => ({
      ...order,
      buyer_name: order.buyer?.business_name ?? mockDb.buyers.find((b) => b.user_id === order.buyer_id)?.business_name,
    })),
    unallocated_orders: mockDb.orders.filter((o) => o.status === 'PLACED').length,
    pending_transfers: mockDb.transfers.filter(
      (t) => t.status === 'APPROVED' || t.status === 'REQUESTED'
    ),
  };
}

export async function assignTrip(data: {
  driver_id: string;
  vehicle_id: string;
  hub_id: string;
  stops: (TripStop & { eta_at?: string })[]; // eta_at: planned arrival as a full timestamp
  type: 'FIRST_MILE' | 'LAST_MILE';
  planned_start?: string;
  planned_km?: number;
  planned_minutes?: number;
}): Promise<Trip> {
  if (!API_DEMO_MODE) {
    const collecting = data.type === 'FIRST_MILE';
    return presentTrip(await requestApi<TripRecord>('/admin/assign', 'POST', {
      driver_user_id: data.driver_id,
      vehicle_id: data.vehicle_id,
      type: data.type,
      [collecting ? 'dest_hub_id' : 'origin_hub_id']: data.hub_id,
      planned_start: data.planned_start,
      planned_km: data.planned_km,
      planned_minutes: data.planned_minutes,
      stops: data.stops.map((stop) => collecting
        ? { type: 'PICKUP', listing_id: stop.listing_id, eta: stop.eta_at }
        : { type: 'DELIVERY', buyer_order_id: stop.order_id, location: stop.location, eta: stop.eta_at }),
    }));
  }
  await delay(400);
  const driver = mockDb.users.find((u) => u.id === data.driver_id);
  const vehicle = mockDb.vehicles.find((v) => v.id === data.vehicle_id);

  const newTrip: Trip = {
    id: 'trip_' + Math.floor(1000 + Math.random() * 9000),
    type: data.type,
    status: 'ASSIGNED',
    driver_id: data.driver_id,
    vehicle_id: data.vehicle_id,
    hub_id: data.hub_id,
    date: getIstDateString(0),
    total_planned_kg: data.stops.reduce((acc, s) => acc + (s.expected_kg || 0), 0),
    stops: data.stops.map((s, idx) => ({
      ...s,
      seq: idx + 1,
      status: 'PLANNED',
    })),
    route_polyline: [
      { lat: 13.0285, lng: 77.54 },
      ...data.stops.flatMap((s) => (s.location ? [s.location] : [])),
      { lat: 13.0285, lng: 77.54 },
    ],
    driver,
    vehicle,
    eta_minutes: 45,
  };

  mockDb.trips.unshift(newTrip);

  // Notify driver channel
  mockRealtime.broadcast(`driver:${data.driver_id}`, 'assignment', newTrip);
  mockRealtime.broadcast('admin:live', 'trip_status', { trip_id: newTrip.id, status: 'ASSIGNED' });

  return newTrip;
}

export async function getAdminTrips(): Promise<Trip[]> {
  if (!API_DEMO_MODE) {
    const { items } = await requestApi<{ items: TripRecord[] }>('/admin/trips?detail=true&limit=200');
    return items.map(presentTrip);
  }
  await delay(200);
  return [...mockDb.trips];
}

export async function getAdminTripById(id: string): Promise<Trip> {
  if (!API_DEMO_MODE) return presentTrip(await requestApi<TripRecord>(`/admin/trips/${encodeURIComponent(id)}`));
  await delay(150);
  const trip = mockDb.trips.find((t) => t.id === id);
  if (!trip) throw new ApiError('NOT_FOUND', 'Trip not found');
  return trip;
}

export async function getAvailableDrivers() {
  if (!API_DEMO_MODE) {
    const drivers = await requestApi<
      { user_id: string; name: string; phone?: string; on_duty: boolean; vehicle?: Vehicle; active_trips: number }[]
    >('/admin/drivers/available');
    return drivers.filter((driver) => driver.on_duty && driver.active_trips === 0 && driver.vehicle);
  }
  await delay(150);
  return mockDb.drivers.map((d) => {
    const user = mockDb.users.find((u) => u.id === d.user_id);
    const vehicle = mockDb.vehicles.find((v) => v.id === d.vehicle_id);
    return {
      ...d,
      name: user?.name || 'Driver',
      phone: user?.phone,
      vehicle,
    };
  });
}

// ==================== 8. PRICING & FORECASTS ====================

export async function getPricingForecasts(): Promise<MLPriceForecast[]> {
  if (!API_DEMO_MODE) throw new ApiError('UNAVAILABLE', 'This operation is unavailable in live mode');
  await delay(200);
  return [...mockDb.priceForecasts];
}

/** What is already ordered and listed for the day of a price. */
export interface DayTrade {
  ordered_kg: number;
  ordered_price: number | null; // average the buyers pay, paise per kg
  listed_kg: number;
}

/** A crop that still needs a price for the day. */
export interface MissingPrice extends DayTrade {
  slug: string;
  name_en: string;
  name_kn: string;
  last_price: { low: number; high: number; reference: number; date: string } | null; // paise per kg
  suggestion: { low: number; high: number } | null; // from the farmer who added the crop, paise per kg
  suggested_by: string | null;
}

export interface PublishedPrice extends DayTrade {
  slug: string; // crop key with dashes, such as "french-beans"
  name_en?: string;
  name_kn?: string;
  low: number; // paise per kg
  high: number;
  reference: number; // the price buyers pay
  published_at: string | null;
  override_reason: string | null;
  can_go_down: boolean; // false once farmers can no longer take their harvest back
}

export interface DayPrices {
  date: string;
  items: PublishedPrice[];
  missing: MissingPrice[];
  fees: number; // our fee on the orders for the day, paise
}

/** Prices already published for tomorrow, and the crops still without one. */
export async function getPublishedPrices(): Promise<DayPrices> {
  if (!API_DEMO_MODE) return requestApi('/admin/prices');
  return { date: getIstDateString(1), items: demoPublished, missing: [], fees: 0 };
}

let demoPublished: PublishedPrice[] = [];

export async function publishPrices(
  items: { crop_id: string; low: number; high: number; reference: number; override_reason?: string }[]
) {
  if (!API_DEMO_MODE) {
    return requestApi<{ date: string; published: number }>('/admin/prices', 'POST', {
      items: items.map(({ crop_id, ...price }) => ({ crop: crop_id, ...price })),
    });
  }
  await delay(350);
  const slugs = items.map((item) => item.crop_id.replace(/_/g, '-'));
  demoPublished = [
    ...demoPublished.filter((price) => !slugs.includes(price.slug)),
    ...items.map((item, index) => ({ ...item, slug: slugs[index], published_at: new Date().toISOString(), override_reason: item.override_reason ?? null, ordered_kg: 0, ordered_price: null, listed_kg: 0, can_go_down: true })),
  ];
  for (const item of items) {
    const crop = mockDb.crops.find((c) => c.id === item.crop_id);
    if (crop) {
      crop.price.low = item.low;
      crop.price.high = item.high;
      crop.price.reference = item.reference;
    }
    const forecast = mockDb.priceForecasts.find((f) => f.crop_id === item.crop_id);
    if (forecast) {
      forecast.current_published_low = item.low;
      forecast.current_published_high = item.high;
      if (item.override_reason) forecast.override_reason = item.override_reason;
    }
  }
  return { date: getIstDateString(1), published: items.length };
}

// ==================== 9. SETTLEMENTS ====================

export async function getAdminSettlements(): Promise<FarmerSettlement[]> {
  if (!API_DEMO_MODE) return getSettlementStatements('/admin/settlements');
  await delay(180);
  return [...mockDb.settlements];
}

export async function approveSettlement(id: string) {
  if (!API_DEMO_MODE) {
    const row = await requestApi<SettlementResponse>(`/admin/settlements/${encodeURIComponent(id)}/approve`, 'POST');
    return toSettlement(row);
  }
  await delay(250);
  const s = mockDb.settlements.find((item) => item.id === id);
  if (s) s.status = 'APPROVED';
  return s;
}
