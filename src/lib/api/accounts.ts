/** Profiles of the signed-in farmer, buyer and driver, and the crews' location reports. */
import { FarmerProfile, LatLng } from '../../types';
import { API_DEMO_MODE, delay, requestApi } from './client';
import { mockDb } from './mock/db';

// ==================== FARMER ====================

export interface MyFarmerProfile {
  village: string | null;
  taluk: string | null;
  district: string | null;
  lat: number | null;
  lng: number | null;
  nearest_hub_id: string | null;
  nearest_hub_name: string | null;
  land_acres: number | null;
  default_min_kg: number;
  upi_id: string | null;
  approved: boolean;
}

export type FarmerProfileChanges = Partial<
  Pick<MyFarmerProfile, 'village' | 'taluk' | 'district' | 'lat' | 'lng' | 'land_acres' | 'upi_id'>
> & { name?: string };

const demoFarmer = (): FarmerProfile => mockDb.farmers.find((f) => f.user_id === 'u_farmer_1') ?? mockDb.farmers[0];

function presentDemoFarmer(farmer: FarmerProfile): MyFarmerProfile {
  return {
    village: farmer.village,
    taluk: farmer.taluk,
    district: farmer.district,
    lat: farmer.location?.lat ?? null,
    lng: farmer.location?.lng ?? null,
    nearest_hub_id: farmer.nearest_hub_id,
    nearest_hub_name: mockDb.hubs.find((h) => h.id === farmer.nearest_hub_id)?.name ?? null,
    land_acres: farmer.land_acres ?? null,
    default_min_kg: farmer.default_min_kg,
    upi_id: farmer.upi_id ?? null,
    approved: true,
  };
}

export async function getMyFarmerProfile(): Promise<MyFarmerProfile> {
  if (!API_DEMO_MODE) return requestApi('/farmers/me');
  await delay(120);
  return presentDemoFarmer(demoFarmer());
}

export async function updateMyFarmerProfile(changes: FarmerProfileChanges): Promise<MyFarmerProfile> {
  if (!API_DEMO_MODE) return requestApi('/farmers/me', 'PUT', changes);
  await delay(200);
  const farmer = demoFarmer();
  farmer.village = changes.village ?? farmer.village;
  farmer.taluk = changes.taluk ?? farmer.taluk;
  farmer.district = changes.district ?? farmer.district;
  farmer.land_acres = changes.land_acres ?? farmer.land_acres;
  farmer.upi_id = changes.upi_id ?? farmer.upi_id;
  if (changes.lat != null && changes.lng != null) farmer.location = { lat: changes.lat, lng: changes.lng };
  return presentDemoFarmer(farmer);
}

// ==================== BUYER ====================

export interface MyBuyerProfile {
  business_name: string;
  business_type: string | null;
  gstin: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  delivery_hub_id: string | null;
  credit_limit: number; // paise
  credit_days: number;
  delivery_fee_per_kg: number; // paise
  approved: boolean;
}

export type BuyerProfileChanges = { business_name: string } & Partial<
  Pick<MyBuyerProfile, 'business_type' | 'gstin' | 'address' | 'lat' | 'lng'>
>;

const demoBuyer = () => mockDb.buyers.find((b) => b.user_id === 'u_buyer_1') ?? mockDb.buyers[0];

export async function getMyBuyerProfile(): Promise<MyBuyerProfile> {
  if (!API_DEMO_MODE) return requestApi('/buyers/me');
  await delay(120);
  const buyer = demoBuyer();
  return {
    business_name: buyer.business_name,
    business_type: buyer.business_type,
    gstin: buyer.gstin ?? null,
    address: buyer.address,
    lat: buyer.location.lat,
    lng: buyer.location.lng,
    delivery_hub_id: buyer.delivery_hub_id,
    credit_limit: buyer.credit_limit,
    credit_days: buyer.credit_days,
    delivery_fee_per_kg: 150,
    approved: true,
  };
}

export async function updateMyBuyerProfile(changes: BuyerProfileChanges): Promise<MyBuyerProfile> {
  if (!API_DEMO_MODE) return requestApi('/buyers/me', 'PUT', changes);
  const buyer = demoBuyer();
  buyer.business_name = changes.business_name;
  buyer.business_type = (changes.business_type as typeof buyer.business_type) ?? buyer.business_type;
  buyer.gstin = changes.gstin ?? buyer.gstin;
  buyer.address = changes.address ?? buyer.address;
  if (changes.lat != null && changes.lng != null) buyer.location = { lat: changes.lat, lng: changes.lng };
  return getMyBuyerProfile();
}

// ==================== DRIVER ====================

export interface MyDriverProfile {
  licence_no: string | null;
  on_duty: boolean;
  home_hub_name: string | null;
  vehicle: { reg_no: string; type: string; capacity_kg: number } | null;
}

export async function getMyDriverProfile(): Promise<MyDriverProfile> {
  if (!API_DEMO_MODE) return requestApi('/driver/me');
  await delay(120);
  const driver = mockDb.drivers.find((d) => d.user_id === 'u_driver_1') ?? mockDb.drivers[0];
  return {
    licence_no: driver.licence_no,
    on_duty: driver.on_duty,
    home_hub_name: mockDb.hubs.find((h) => h.id === driver.home_hub_id)?.name ?? null,
    vehicle: mockDb.vehicles.find((v) => v.id === driver.vehicle_id) ?? null,
  };
}

export async function setDriverDuty(on_duty: boolean): Promise<MyDriverProfile> {
  if (!API_DEMO_MODE) return requestApi('/driver/me/duty', 'PUT', { on_duty });
  const driver = mockDb.drivers.find((d) => d.user_id === 'u_driver_1') ?? mockDb.drivers[0];
  driver.on_duty = on_duty;
  return getMyDriverProfile();
}

export async function reportDriverLocation(ping: LatLng & {
  trip_id: string;
  accuracy_m?: number;
  speed_kmh?: number;
  heading?: number;
}): Promise<void> {
  if (API_DEMO_MODE) return;
  await requestApi('/driver/location', 'POST', ping);
}

// ==================== SHARED ====================

/** Changes the signed-in user's own name. */
export async function updateMyName(name: string): Promise<void> {
  if (API_DEMO_MODE) return;
  await requestApi('/me', 'PUT', { name });
}
