/**
 * Drives a lorry along a real road, so the live screens can be watched without a driver on the road.
 * It places an order, stocks the hub, gives the trip to a driver and then sends positions the way the driver's phone does.
 *
 * Needs the app running with sample data (see README). Works only against this computer.
 *   node e2e/drive.mjs [minutes for the whole way, default 4]
 */
import { passwordOf } from './logins.mjs';

const API = 'http://localhost:8000/api/v1';
const SITE = 'http://localhost:5173';
const minutes = Number(process.argv[2] ?? 4);
const EVERY = 3; // seconds between two positions
const DOOR = { lat: 12.9116, lng: 77.6474 }; // HSR Layout
const KOLAR = 'Kolar Village Mini Hub';

const wait = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));
const call = (token) => async (path, body, method = body === undefined ? 'GET' : 'POST') => {
  const answer = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await answer.text();
  if (!answer.ok) throw new Error(`${method} ${path}: ${answer.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
};
const login = async (phone) => call((await call()('/auth/login', { phone, password: passwordOf(phone) })).access_token);
const list = (answer) => answer.items ?? answer;

const [buyer, driver, admin] = await Promise.all(['9876543201', '9876543203', '9876543204'].map(login));

const running = list(await driver('/driver/me/trips?active=true'))[0];
let trip = running?.type === 'LAST_MILE' ? running : null;
if (running && !trip) throw new Error('The driver is on a collection. Finish or cancel that trip first.');
if (!trip) {
  const [crops, hubs, drivers] = (await Promise.all([admin('/crops'), admin('/hubs'), admin('/admin/drivers')])).map(list);
  const crop = crops.find(({ name_en }) => name_en === 'Tomato');
  const hub = hubs.find(({ name }) => name === KOLAR);
  const suresh = drivers.find(({ phone }) => phone.endsWith('9876543203'));
  const order = await buyer('/orders/checkout', {
    slot: '08:30-11:30', payment_mode: 'PREPAID', address: '14th Main, HSR Layout, Bengaluru', items: [{ crop_id: crop.id, qty_kg: 40 }],
  });
  await admin(`/hubs/${hub.id}/stock-adjust`, { crop_id: crop.id, delta_kg: 40, reason: 'ADJUSTMENT', notes: 'Stock for a test drive' });
  await admin(`/admin/orders/${order.id}/allocate`, { items: [{ crop_id: crop.id, confirmed_kg: 40 }], payment_reference: `TEST-${order.id.slice(0, 8)}` });
  trip = await admin('/admin/assign', {
    driver_user_id: suresh.user_id, vehicle_id: suresh.vehicle_id, type: 'LAST_MILE', origin_hub_id: hub.id,
    stops: [{ type: 'DELIVERY', buyer_order_id: order.id, location: DOOR, eta: new Date(Date.now() + minutes * 60_000).toISOString() }],
  });
  await driver(`/trips/${trip.id}/acknowledge`, {});
  await driver(`/trips/${trip.id}/start`, {});
  await driver('/driver/location', { trip_id: trip.id, lat: hub.lat, lng: hub.lng, speed_kmh: 0 });
}

const { line, source } = await driver(`/trips/${trip.id}/route`);
if (line.length < 2) throw new Error('No road for this trip. Is the routing service running?');

// Points at equal distances along the road
const flat = Math.cos((13 * Math.PI) / 180);
const gap = ([a, b], [c, d]) => Math.hypot(c - a, (d - b) * flat) * 111.2;
const at = [0];
for (let i = 1; i < line.length; i++) at.push(at[i - 1] + gap(line[i - 1], line[i]));
const whole = at[at.length - 1];
const steps = Math.max(2, Math.round((minutes * 60) / EVERY));

const orders = list(await buyer('/orders'));
const onTheWay = orders.find(({ status }) => status === 'OUT_FOR_DELIVERY');
console.log(`${whole.toFixed(0)} km by ${source === 'road' ? 'road' : 'straight line'}, in about ${minutes} min. Open one of these:`);
if (onTheWay) console.log(`  buyer   ${SITE}/buyer/orders/${onTheWay.id}`);
console.log(`  admin   ${SITE}/admin\n  driver  ${SITE}/driver/trip/${trip.id}`);

let i = 1;
for (let step = 1; step <= steps; step++) {
  const km = (whole * step) / steps;
  while (i < at.length - 1 && at[i] < km) i++;
  const share = Math.min(1, (km - at[i - 1]) / (at[i] - at[i - 1] || 1));
  const [lat, lng] = [0, 1].map((n) => line[i - 1][n] + (line[i][n] - line[i - 1][n]) * share);
  await driver('/driver/location', { trip_id: trip.id, lat, lng, speed_kmh: 42 });
  if (step % 10 === 0 || step === steps) console.log(`  ${(whole - km).toFixed(1)} km to go`);
  await wait(EVERY);
}
console.log('The lorry is at the door. In the driver app: "I have arrived", then "Record the delivery".');
