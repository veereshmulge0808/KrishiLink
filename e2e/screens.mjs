/**
 * Opens every screen on a phone and on a computer and reports what is broken: errors, failed requests,
 * content wider than the screen, empty pages, and text such as "undefined" or "NaN".
 *
 * Needs the app running with sample data (see README) and Google Chrome.
 *   node e2e/screens.mjs [folder for screenshots] [role or path, ...]
 */
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { PASSWORD, PHONES } from './logins.mjs';

const SITE = process.env.APP_URL ?? 'http://localhost:5173';
const [shots, ...only] = process.argv.slice(2);
const SIZES = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } };
const SCREENS = {
  guest: ['/', '/auth/login'],
  buyer: ['/buyer', '/buyer/cart', '/buyer/orders', '/buyer/account'],
  farmer: ['/farmer', '/farmer/threshold', '/farmer/pickup', '/farmer/payments', '/farmer/profile'],
  driver: ['/driver', '/driver/history', '/driver/profile'],
  admin: ['', '/dispatch', '/trips', '/orders', '/hubs', '/transfers', '/pricing', '/forecasts', '/payments', '/farmers', '/buyers', '/drivers', '/settings'].map((page) => `/admin${page}`),
  hub_staff: ['/admin/hubs', '/admin/transfers'],
};

const browser = await chromium.launch({ channel: 'chrome' });
if (shots) await mkdir(shots, { recursive: true });

async function login(role) {
  const context = await browser.newContext();
  if (role !== 'guest') {
    const page = await context.newPage();
    await page.goto(`${SITE}/auth/login`);
    const phone = page.locator('input[type=tel]');
    const demo = page.locator('.grid > button').nth(Object.keys(PHONES).indexOf(role));
    await phone.or(page.locator('.grid > button')).first().waitFor();
    if (await phone.count()) {
      await phone.fill(PHONES[role]);
      await page.locator('input[type=password]').fill(PASSWORD);
      await page.locator('form button[type=submit]').click();
    } else {
      await demo.click(); // the demo build has one button per role
    }
    await page.waitForURL((url) => !url.pathname.startsWith('/auth'));
  }
  const state = await context.storageState();
  await context.close();
  return state;
}

async function check({ role, path, size, storageState }) {
  const context = await browser.newContext({ viewport: SIZES[size], screen: SIZES[size], isMobile: size === 'phone', hasTouch: size === 'phone', storageState });
  const page = await context.newPage();
  const notes = new Set();
  page.on('pageerror', (error) => notes.add(error.message));
  page.on('console', (message) => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && notes.add(message.text().slice(0, 160)));
  page.on('response', (response) => response.status() >= 400 && response.url().includes('/api/') && notes.add(`${response.status()} ${response.url()}`));
  await page.goto(SITE + path);
  await page.waitForTimeout(1800);
  if (new URL(page.url()).pathname !== path) notes.add(`went to ${page.url()}`);
  const found = await page.evaluate(() => ({
    extra: document.documentElement.scrollWidth - screen.width,
    odd: document.body.innerText.match(/undefined|NaN|Invalid Date|\[object/g) ?? [],
    length: document.body.innerText.length,
  }));
  if (found.extra > 1) notes.add(`${found.extra}px wider than the screen`);
  if (found.odd.length) notes.add(`shows ${found.odd.join(', ')}`);
  if (found.length < 60) notes.add('is empty');
  if (shots) await page.screenshot({ path: `${shots}/${size}-${path.slice(1).replaceAll('/', '-') || 'home'}.png` });
  await context.close();
  return [...notes].map((note) => `${role} ${size} ${path}: ${note}`);
}

const jobs = [];
await Promise.all(Object.entries(SCREENS).map(async ([role, paths]) => {
  const wanted = paths.filter((path) => only.length === 0 || only.includes(role) || only.includes(path));
  if (wanted.length === 0) return;
  if (role === 'hub_staff' && process.env.DEMO) return; // the demo build has no hub staff
  const storageState = await login(role);
  for (const path of wanted) for (const size of Object.keys(SIZES)) jobs.push({ role, path, size, storageState });
}));

const total = jobs.length;
const problems = [];
await Promise.all(Array.from({ length: 6 }, async () => {
  while (jobs.length) problems.push(...(await check(jobs.shift())));
}));
await browser.close();
console.log(problems.length ? problems.join('\n') : `All ${total} screens are fine.`);
process.exitCode = problems.length ? 1 : 0;
