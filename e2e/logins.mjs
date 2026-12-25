// The sample logins. Farmers, buyers and drivers share one public password. Admin and hub staff have a private one,
// made on each computer by app/seed_local.py. STAFF_PASSWORD replaces it for a test database.
import { readFileSync } from 'node:fs';

export const PHONES = { buyer: '9876543201', farmer: '9876543202', driver: '9876543203', admin: '9876543204', hub_staff: '9876543205' };
const STAFF = [PHONES.admin, PHONES.hub_staff];
const NOTE = new URL('../services/api/krishilink.staff-logins.txt', import.meta.url);

export function passwordOf(phone) {
  if (!STAFF.includes(phone)) return '123456';
  if (process.env.STAFF_PASSWORD) return process.env.STAFF_PASSWORD;
  const line = readFileSync(NOTE, 'utf8').split('\n').find((text) => text.startsWith(phone));
  if (!line) throw new Error(`No login for ${phone} in ${NOTE.pathname}. Set STAFF_PASSWORD instead.`);
  return line.split(/\s+/)[1];
}
