export type Role = 'buyer' | 'farmer' | 'driver' | 'admin' | 'hub_staff';

export type StockStatus = 'OUT' | 'LOW' | 'SUFFICIENT';

export type TripStatus =
  | 'ASSIGNED'
  | 'ACKNOWLEDGED'
  | 'STARTED'
  | 'AT_HUB'
  | 'RETURNED'
  | 'CLOSED'
  | 'CANCELLED'
  | 'INCIDENT';

export type TripType = 'FIRST_MILE' | 'MIDDLE_MILE' | 'LAST_MILE' | 'TRANSFER';

export type StopType = 'PICKUP' | 'HUB' | 'DELIVERY';

export type StopStatus =
  | 'PLANNED'
  | 'EN_ROUTE'
  | 'ARRIVED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'SKIPPED';

export type OrderStatus =
  | 'PLACED'
  | 'CONFIRMED'
  | 'PARTIAL'
  | 'ASSIGNED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export type TransferStatus =
  | 'SUGGESTED'
  | 'REQUESTED'
  | 'APPROVED'
  | 'ASSIGNED'
  | 'IN_TRANSIT'
  | 'RECEIVED'
  | 'REJECTED'
  | 'CANCELLED';

export type ListingStatus =
  | 'DRAFT'
  | 'INELIGIBLE'
  | 'ELIGIBLE'
  | 'SCHEDULED'
  | 'COLLECTED'
  | 'CANCELLED'
  | 'EXPIRED';

export type Grade = 'A' | 'B' | 'REJECT';

export type HubType = 'main' | 'village' | 'city';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface User {
  id: string;
  phone: string;
  role: Role;
  name: string;
  email?: string;
  employee_id?: string;
  language: 'kn' | 'en';
  needs_onboarding?: boolean;
  profile?: any;
}

export interface FarmerProfile {
  id?: string;
  user_id: string;
  village: string;
  taluk: string;
  district: string;
  address?: string;
  location?: LatLng;
  nearest_hub_id: string;
  land_acres?: number;
  default_min_kg: number;
  upi_id?: string;
  reliability_score: number;
  crop_thresholds?: Record<string, number>; // crop_id -> min_kg
}

export interface BuyerProfile {
  user_id: string;
  business_name: string;
  business_type: 'restaurant' | 'caterer' | 'hostel' | 'wholesaler' | 'retailer';
  gstin?: string;
  address: string;
  location: LatLng;
  delivery_hub_id: string;
  credit_limit: number; // in paise
  credit_days: number;
  credit_due?: number; // in paise
}

export interface DriverProfile {
  user_id: string;
  licence_no: string;
  vehicle_id: string;
  home_hub_id: string;
  on_duty: boolean;
  vehicle?: Vehicle;
}

export interface Vehicle {
  id: string;
  reg_no: string;
  type: string;
  capacity_kg: number;
  ownership: 'own' | 'rent';
  active: boolean;
}

export interface Hub {
  id: string;
  name: string;
  type: HubType;
  parent_hub_id?: string | null;
  location: LatLng;
  address: string;
  capacity_kg: number;
  has_cold_room: boolean;
  active: boolean;
}

export interface Crop {
  id: string;
  slug?: string; // crop key with dashes, such as "french-beans"
  name_en: string;
  name_kn: string;
  category: 'leafy' | 'roots' | 'fruit_veg' | 'gourds' | 'herbs';
  unit: string;
  min_order_kg: number;
  shelf_life_days: number;
  is_organic?: boolean;
  price: {
    low: number; // paise per kg
    high: number; // paise per kg
    reference?: number; // paise per kg, the price charged
    currency: string;
    date: string;
  };
  has_live_price?: boolean;
  price_is_indicative?: boolean;
  availability?: StockStatus;
  hub_available_kg?: number;
  farmer_available_kg?: number;
  farmer_listing_count?: number;
  farmer_villages?: string[];
  next_ready_by?: string | null;
  latest_listing_at?: string | null;
}

export interface FarmerListing {
  id: string;
  farmer_id: string;
  farmer_name?: string;
  village?: string;
  location?: LatLng | null;
  nearest_hub_id?: string | null;
  crop_id: string;
  crop_name?: string;
  crop_name_kn?: string;
  category?: string;
  is_organic?: boolean;
  est_kg: number;
  ready_by: string; // Formatted clock time or empty string
  ready_by_iso?: string | null;
  listing_date: string;
  status: ListingStatus;
  min_kg_applied: number;
  message_kn?: string;
  message_en?: string;
  cutoff_at: string;
  created_at: string;
  price_per_kg?: number | null; // paise, for the listing date. Empty until the price is out
  crop?: Crop;
}

export interface MarketplaceListing {
  id: string;
  crop_id: string;
  crop_name_en: string;
  crop_name_kn: string;
  category: string;
  is_organic: boolean;
  unit: string;
  est_kg: number;
  listing_date: string;
  ready_by: string;
  ready_by_iso?: string | null;
  status: ListingStatus;
  farmer_name: string;
  village?: string | null;
  taluk?: string | null;
  district?: string | null;
  price?: {
    low: number;
    high: number;
    reference?: number;
    currency: string;
    date: string;
  } | null;
  price_is_indicative?: boolean;
  created_at: string;
}

export interface OrderItem {
  crop_id: string;
  crop_name?: string;
  qty_kg: number;
  confirmed_kg?: number;
  delivered_kg?: number;
  rejected_kg?: number;
  price_per_kg?: number; // paise
  price_per_kg_locked?: number; // paise
  note?: 'FULL' | 'PARTIAL' | 'OUT_OF_STOCK';
  substitute_suggestions?: string[]; // crop_ids
  crop?: Crop;
}

export interface Order {
  id: string;
  buyer_id: string;
  delivery_date: string;
  slot: string; // e.g. "08:30-11:30"
  payment_mode: 'PREPAID' | 'CREDIT' | 'UPI';
  payment_status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'REFUNDED';
  refund?: number; // paise to give back after a cancellation or a return
  refund_sent?: boolean;
  refund_reference?: string | null;
  status: OrderStatus;
  items: OrderItem[];
  subtotal?: number; // in paise
  delivery_fee?: number; // in paise
  total: number; // in paise
  address: string;
  location: LatLng | null;
  created_at: string;
  delivery_otp?: string;
  trip_id?: string;
  payment_upi_id?: string; // where the buyer should pay; set by the operations team
  // Only on orders loaded by the operations team
  buyer_name?: string;
  buyer_phone?: string;
  delivery_hub_id?: string;
  delivery_hub_name?: string;
  payment_reference?: string;
  buyer?: BuyerProfile & { name: string; phone: string };
}

export interface ReceiptLine {
  id?: string;
  crop_id: string;
  kg_received: number;
  grade: Grade;
  photo_url?: string;
  crop?: Crop;
}

export interface DeliveryItem {
  crop_id: string;
  crop_name?: string;
  qty_kg: number;
  confirmed_kg?: number;
}

export interface TripStop {
  id: string;
  trip_id: string;
  seq: number;
  type: StopType;
  status: StopStatus;
  location: LatLng | null;
  name: string;
  address: string;
  phone?: string;
  listing_id?: string;
  crop_id?: string;
  order_items?: DeliveryItem[];
  expected_kg: number;
  actual_kg?: number;
  eta: string;
  distance_km?: number;
  farmer_id?: string;
  buyer_id?: string;
  order_id?: string;
  hub_id?: string;
  receipt_lines?: ReceiptLine[];
  farmer_confirmed?: boolean;
  buyer_confirmed?: boolean;
  skipped_reason?: string;
  arrived_at?: string;
  completed_at?: string;
}

export interface Trip {
  id: string;
  type: TripType;
  status: TripStatus;
  driver_id: string;
  vehicle_id: string;
  hub_id: string;
  date: string;
  start_time?: string;
  end_time?: string;
  total_planned_kg: number;
  total_actual_kg?: number;
  hub_weighed_kg?: number;
  variance_percent?: number;
  stops: TripStop[];
  route_polyline: LatLng[];
  current_location?: LatLng & { heading: number; speed_kmh: number; updated_at: string };
  eta_minutes?: number;
  driver?: { id?: string; name: string; phone?: string };
  vehicle?: Vehicle;
  incident_notes?: string;
  /** Minutes to wait at a farm before it may be skipped, from Settings */
  farmer_wait_minutes?: number;
  origin_name?: string;
  destination_name?: string;
}

export interface HubStockCell {
  crop_id: string;
  status: StockStatus;
  suggested: StockStatus;
  set_by: string;
  set_at: string;
  exact_kg?: number;
}

export interface HubStockRow {
  hub: Hub;
  cells: Record<string, HubStockCell>; // crop_id -> cell
}

export interface TransferRequest {
  id: string;
  from_hub_id: string;
  to_hub_id: string;
  crop_id: string;
  requested_kg: number;
  status: TransferStatus;
  urgency: 'LOW' | 'NORMAL' | 'HIGH' | 'CRITICAL';
  created_at: string;
  approved_at?: string;
  driver_id?: string;
  vehicle_id?: string;
  trip_id?: string;
  distance_km: number;
  eta_hours: number;
  from_hub?: Hub;
  to_hub?: Hub;
  crop?: Crop;
  rejection_reason?: string;
}

export interface MLPriceForecast {
  crop_id: string;
  crop_name_en: string;
  crop_name_kn: string;
  date: string;
  p10: number; // paise
  p50: number; // paise
  p90: number; // paise
  current_published_low: number;
  current_published_high: number;
  override_reason?: string;
  confidence: number;
  trend: { date: string; p50: number; actual?: number }[];
}

export interface MLDemandForecast {
  hub_id: string;
  crop_id: string;
  date: string;
  q10_kg: number;
  q50_kg: number;
  q90_kg: number;
  suggested_procure_kg: number;
  historical_accuracy: number; // e.g. 0.92
}

export interface FarmerSettlement {
  id: string;
  farmer_id: string;
  farmer_name: string;
  date: string;
  accepted_kg: number;
  gross_amount: number; // paise
  commission_amount: number; // paise
  logistics_share: number; // paise
  net_amount: number; // paise
  status: 'DUE' | 'APPROVED' | 'PAID';
  paid_at?: string;
  utr?: string;
  upi_id?: string;
}

export interface AlertItem {
  id: string;
  type: 'LOGIN' | 'DELAY' | 'STOCK_LOW' | 'STOCK_OUT' | 'VARIANCE' | 'INCIDENT' | 'THRESHOLD_WARNING'
    | 'NEW_ORDER' | 'ORDER' | 'PAYMENT' | 'PRICING' | 'TRANSFER';
  severity: 'low' | 'medium' | 'high' | 'critical';
  title: string;
  title_kn?: string;
  message: string;
  message_kn?: string;
  timestamp: string;
  entity_id?: string;
  entity_type?: string;
  action_label?: string;
  action_label_kn?: string;
  action_route?: string;
}
