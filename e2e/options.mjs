/**
 * Every option of every portal that the journey does not use: filters, forms, refusals, photos, languages,
 * colours, exports, transfers between hubs. Each check says what it did, and a failed one does not stop the rest.
 *
 * Needs the app running with fresh sample data (see README) and Google Chrome.
 *   node e2e/options.mjs [folder for screenshots of failures] [part of a check's name, ...]
 */
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { PASSWORD, PHONES } from './logins.mjs';

const SITE = process.env.APP_URL ?? 'http://localhost:5173';
const [SHOTS, ...only] = process.argv.slice(2);
const DESK = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const KOLAR = { latitude: 13.1672, longitude: 78.0821 };
const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const browser = await chromium.launch({ channel: 'chrome' });
const failed = [];
let passed = 0;
let page; // the page the running check looks at

async function visit(viewport = DESK) {
  const context = await browser.newContext({ viewport, permissions: ['geolocation'], geolocation: KOLAR, acceptDownloads: true });
  const opened = await context.newPage();
  opened.setDefaultTimeout(8_000);
  opened.setDefaultNavigationTimeout(30_000);
  opened.problems = [];
  opened.on('pageerror', (error) => opened.problems.push(error.message));
  opened.on('console', (message) => message.text().startsWith('Screen failed') && opened.problems.push(message.text()));
  opened.on('response', (response) => response.status() >= 500 && opened.problems.push(`${response.status()} ${response.url()}`));
  return opened;
}

async function login(target, phone, password = PASSWORD) {
  await target.goto(`${SITE}/auth/login`);
  await target.locator('input[type=tel]').fill(phone);
  await target.locator('input[type=password]').fill(password);
  await target.locator('form button[type=submit]').click();
}

async function open(role, viewport) {
  const opened = await visit(viewport);
  await login(opened, PHONES[role]);
  await opened.waitForURL((url) => !url.pathname.startsWith('/auth'));
  return opened;
}

async function check(name, steps) {
  if (only.length && !only.some((part) => name.includes(part))) return;
  page.problems.length = 0;
  try {
    await steps();
    assert.deepEqual(page.problems, [], 'no script errors and no broken answers');
    passed += 1;
    console.log(`ok    ${name}`);
  } catch (error) {
    failed.push(name);
    console.log(`FAIL  ${name}\n      ${error.message.split('\n').slice(0, 8).join('\n      ')}\n      at ${page.url()}`);
    if (SHOTS) {
      await mkdir(SHOTS, { recursive: true });
      await page.screenshot({ path: `${SHOTS}/${name.replace(/\W+/g, '-')}.png` });
    }
    await page.keyboard.press('Escape');
  }
}

const go = (path) => page.goto(SITE + path);
const button = (name, options = {}) => page.getByRole('button', { name, ...options });
const press = (name, options) => button(name, options).first().click();
const see = (text) => page.getByText(text).first().waitFor();
const gone = (text) => page.getByText(text).first().waitFor({ state: 'detached' });
const dialog = () => page.getByRole('dialog');
const language = () => page.getByRole('button', { name: /Switch Language|ಭಾಷೆ/ }).first().click();
const row = (text) => page.locator('tbody tr', { hasText: text });

// ---------- Visitors ----------
page = await visit();
await check('visitor: the times of the night tell five different chapters', async () => {
  await go('/');
  const times = page.getByRole('navigation', { name: 'Times of the night' }).getByRole('button');
  assert.equal(await times.count(), 6);
  for (const [index, title] of ['Kitchens finish ordering', 'The routes are planned', 'Weighed at the farm', 'Checked again at the hub', 'At the kitchen door'].entries()) {
    await times.nth(index + 1).click();
    await page.locator('div[aria-hidden=false]', { hasText: title }).waitFor({ timeout: 15_000 });
  }
});
await check('visitor: Kannada stays on after a reload, English comes back', async () => {
  await language();
  await see('ಸಮಯ ಒತ್ತಿ');
  await page.reload();
  await see('ಸಮಯ ಒತ್ತಿ');
  await language();
  await see('Tap a time');
});
await check('visitor: both doors lead to the right form', async () => {
  await page.getByRole('link', { name: 'Order for my kitchen' }).last().click();
  await page.getByLabel('Business name').waitFor();
  await go('/');
  await page.getByRole('link', { name: 'Sell my harvest' }).last().click();
  await page.getByLabel('Full name').waitFor();
});
await check('visitor: private pages ask for a login', async () => {
  for (const path of ['/buyer', '/farmer', '/driver', '/admin', '/admin/payments']) {
    await go(path);
    await page.waitForURL('**/auth/login');
  }
});
await check('visitor: a page opened again waits for a slow server without showing the login page', async () => {
  const visitor = page;
  page = await open('farmer', PHONE);
  try {
    const seen = [];
    page.on('framenavigated', (frame) => seen.push(new URL(frame.url()).pathname));
    await page.route('**/api/v1/me', async (route) => { await new Promise((done) => setTimeout(done, 1500)); await route.continue(); });
    await go('/farmer/payments');
    await see('On its way');
    await see('No payments yet');
    assert.deepEqual([...new Set(seen)], ['/farmer/payments']);
    // A login the server does not know any more still ends at the login page
    await page.evaluate(() => { localStorage.setItem('krishilink_token', 'old'); localStorage.setItem('krishilink_refresh_token', 'old'); });
    await go('/farmer/payments');
    await page.waitForURL('**/auth/login');
  } finally {
    await page.context().close();
    page = visitor;
  }
});
await check('visitor: a wrong password is refused in words', async () => {
  await login(page, '9811100099', 'not-the-password');
  await page.getByRole('alert').waitFor();
});
await check('visitor: a kitchen opens an account and the team approves it', async () => {
  await go('/auth/login?mode=register&role=buyer');
  await page.getByLabel('Business name').fill('Cafe Malnad');
  await page.locator('input[type=tel]').fill('9811100001');
  await page.getByLabel('Business type').selectOption({ index: 2 });
  await page.getByLabel('Delivery address').fill('4 Temple Road, Malleshwaram');
  await page.locator('input[type=password]').fill('malnad-coffee');
  await press('Create account', { exact: true });
  await page.locator('form button[type=submit]').click().catch(() => {});
  await page.waitForURL('**/buyer');
  await go('/buyer/account');
  await see('Our team still has to verify your business.');
});
page = await visit();
await check('visitor: a farmer opens an account', async () => {
  await go('/auth/login?mode=register&role=farmer');
  await page.getByLabel('Full name').fill('Lakshmi Devi');
  await page.locator('input[type=tel]').fill('9811100002');
  await page.getByLabel('Village').fill('Vemgal');
  await page.getByLabel('Taluk').fill('Kolar');
  await page.locator('input[type=password]').fill('vemgal-tomato');
  await page.locator('form button[type=submit]').click();
  await page.waitForURL('**/farmer');
  await go('/farmer/profile');
  await see('Our team still has to verify your account.');
});

// ---------- Buyer ----------
page = await open('buyer');
const crops = () => page.locator('main h3, main h4').allInnerTexts();
await check('buyer: search, groups and filters change the list', async () => {
  await go('/buyer');
  await page.getByRole('heading', { name: 'Tomato', exact: true }).first().waitFor();
  const all = (await crops()).length;
  await page.getByLabel('Find a vegetable').fill('oni');
  await page.getByRole('heading', { name: 'Potato', exact: true }).waitFor({ state: 'detached' });
  await page.getByRole('heading', { name: 'Onion', exact: true }).first().waitFor();
  await page.getByLabel('Find a vegetable').fill('zzz');
  await see('Nothing matches');
  await press('Show the whole list');
  await page.getByRole('heading', { name: 'Tomato', exact: true }).first().waitFor();
  const group = page.locator('button[aria-pressed]');
  for (let index = 1; index < await group.count(); index += 1) {
    await group.nth(index).click();
    assert.equal(await group.nth(index).getAttribute('aria-pressed'), 'true');
    await page.waitForTimeout(400);
    assert.ok((await crops()).length < all, `filter ${index} makes the list shorter`);
    await group.nth(index < 6 ? 0 : index).click();
    await page.waitForTimeout(300);
  }
});
await check('buyer: the basket counts, changes and empties', async () => {
  await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (/cart/i.test(key)) localStorage.removeItem(key); });
  await go('/buyer');
  await press('Add', { exact: true });
  await press('Add', { exact: true });
  await page.getByRole('link', { name: /Open basket/ }).click();
  await page.waitForURL('**/buyer/cart');
  const lines = page.locator('main li[data-row]');
  await lines.nth(1).waitFor();
  assert.equal(await lines.count(), 2);
  const kg = lines.first().getByLabel('Quantity in kg');
  const before = Number(await kg.inputValue());
  await lines.first().getByRole('button', { name: 'Increase quantity' }).click();
  assert.equal(Number(await kg.inputValue()), before + 5);
  await lines.first().getByRole('button', { name: 'Decrease quantity' }).click();
  await lines.first().getByRole('button', { name: 'Decrease quantity' }).click(); // below the smallest order: the line goes
  await page.waitForFunction(() => document.querySelectorAll('main li[data-row]').length === 1);
  await page.getByText('9:30 – 11:30 AM').click();
  assert.ok(await page.getByRole('radio', { name: '9:30 – 11:30 AM' }).isChecked());
  await press('Empty basket');
  await see('Your basket is empty');
});
await check('buyer: an order is placed, opened, cancelled and ordered again', async () => {
  await go('/buyer');
  await press('Add', { exact: true });
  await go('/buyer/cart');
  await press('Review order');
  await press('Back to basket');
  await press('Review order');
  await press(/place order/i);
  await see('Order sent');
  await press('View this order');
  await page.waitForURL('**/buyer/orders/*');
  await press('Show my code');
  const code = page.locator('p.font-mono', { hasText: /^\d{4}$/ });
  const first = await code.innerText();
  const answer = page.waitForResponse((response) => response.url().includes('/delivery-code'));
  await press('Code not working? Get a new one');
  await answer;
  await page.waitForTimeout(300);
  assert.match(await code.innerText(), /^\d{4}$/);
  assert.ok(first);
  await press('Cancel this order');
  await press('Keep order');
  await press('Cancel this order');
  await press('Yes, cancel it');
  await see('Cancelled');
  await go('/buyer/orders');
  await press(/again|reorder/i);
  await page.waitForURL('**/buyer/cart');
  await page.locator('main li[data-row]').first().waitFor();
});
await check('buyer: details, map point and photo are saved', async () => {
  await go('/buyer/account');
  await press('Edit details');
  await page.getByLabel('GSTIN').fill('29abcde1234f1z5');
  await page.getByRole('textbox', { name: 'Delivery address' }).fill('12 Main Road, HSR Layout, Bengaluru 560102');
  await press('Save', { exact: true });
  await see('29ABCDE1234F1Z5');
  await press('Save where I am now');
  await see('Your delivery point is saved.');
  await page.locator('input[type=file]').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PICTURE });
  await page.locator('main img[src^="data:"]').waitFor();
  await page.reload();
  await page.locator('main img[src^="data:"]').waitFor();
  await press('Remove');
  await page.locator('main img[src^="data:"]').waitFor({ state: 'detached' });
});
await check('buyer: the other portals stay closed', async () => {
  for (const path of ['/admin', '/admin/hubs', '/farmer', '/driver']) {
    await go(path);
    await page.waitForURL('**/buyer');
  }
});

// ---------- Farmer ----------
page = await open('farmer', PHONE);
await check('farmer: a harvest is listed, changed and taken back', async () => {
  await go('/farmer');
  await page.getByLabel('Find a crop').fill('cori');
  await page.locator('.touch-crop button').first().click();
  await press('One crate more');
  await press('One crate less');
  await page.getByLabel('Know the exact weight? Type it').fill('12');
  await see(/The lorry comes from \d+ kg/);
  await page.getByLabel('Know the exact weight? Type it').fill('45');
  await page.getByLabel('Ready by').selectOption('06:00 AM');
  await press('List 45 kg');
  await see('It is on the list');
  await press('Done');
  await gone('It is on the list');
  await page.getByLabel('Find a crop').fill('');
  await press('Change Coriander');
  await page.getByLabel('Know the exact weight? Type it').fill('55');
  await press('Change to 55 kg');
  await press('Done');
  await see('Coriander, 55 kg');
  await press('Take back Coriander');
  await gone('Coriander, 55 kg');
});
await check('farmer: any later day can be chosen, and the sheet closes', async () => {
  await page.locator('.touch-crop button').first().click();
  await press('Another day');
  await page.getByLabel('Date').waitFor();
  await dialog().getByRole('button', { name: 'Close' }).click();
  await dialog().waitFor({ state: 'detached' });
});
await check('farmer: a crop that is already there is not added twice', async () => {
  await press('Other crop');
  await page.getByLabel('Name in English').fill('tomato');
  await see('is already in the list');
  await press(/count the crates/);
  await see('Which day should the lorry come?');
  await page.keyboard.press('Escape');
});
await check('farmer: the smallest pickup works with the keys', async () => {
  await go('/farmer/threshold');
  const weight = page.getByLabel('Weight in kg');
  await page.waitForFunction(() => document.querySelector('main input')?.value !== '');
  await press('Clear input');
  await press('2', { exact: true });
  await press('5', { exact: true });
  assert.equal(await weight.inputValue(), '25');
  await press('+10');
  assert.equal(await weight.inputValue(), '35');
  await press('Backspace');
  assert.equal(await weight.inputValue(), '3');
  await press('0', { exact: true });
  await press(/crop/i, { expanded: false });
  await page.getByLabel('Tomato (kg)', { exact: true }).fill('40');
  await page.locator('main button:visible', { hasText: 'Save' }).click();
  await page.waitForURL('**/farmer');
  await go('/farmer/profile');
  await see('30 kg');
});
await check('farmer: details and the farm location are saved', async () => {
  await press('Edit details');
  await page.getByLabel('Village').fill('Vemgal');
  await page.getByLabel('Land (acres)').fill('3.5');
  await page.getByLabel('UPI ID').fill('not a upi id');
  await press('Save', { exact: true });
  await dialog().getByRole('alert').waitFor();
  await page.getByLabel('UPI ID').fill('ramesh@okbank');
  await press('Save', { exact: true });
  await see('Your details are saved.');
  await see('3.5 acres');
  await press('Save where I am now');
  await see('Your farm location is saved.');
});
await check('farmer: pickup and money pages have an answer without a trip', async () => {
  await go('/farmer/pickup');
  await press('Post a harvest');
  await page.waitForURL('**/farmer');
  await go('/farmer/payments');
  await see('No payments yet');
});

// ---------- Admin: people and rules ----------
const admin = page = await open('admin');
await check('admin: the menu opens every page and gets smaller', async () => {
  for (const name of ['Orders', 'Plan routes', 'Trips', 'Hubs', 'Transfers', 'Farmers', 'Buyers', 'Drivers', 'Prices', 'Forecasts', 'Payments', 'Settings']) {
    await page.locator('aside').getByRole('link', { name: new RegExp(name, 'i') }).first().click();
    await page.locator('main h2').first().waitFor();
  }
  await press('Make menu smaller');
  await press('Make menu wider');
  const dark = () => page.evaluate(() => document.documentElement.classList.contains('dark'));
  await press('Use dark colours');
  assert.ok(await dark());
  await page.reload();
  await button('Use light colours').waitFor();
  assert.ok(await dark(), 'the colours stay after a reload');
  await press('Use light colours');
  assert.ok(!(await dark()));
  await page.getByRole('button', { name: /^\d+ alerts$/ }).click();
  await page.waitForURL('**/admin#alerts');
});
await check('admin: a farmer is added, changed and found', async () => {
  await go('/admin/farmers');
  await press('Add farmer');
  await page.getByLabel('Name', { exact: true }).fill('Siddappa H');
  await page.getByLabel('Phone').fill('9811100003');
  await page.getByLabel('First password').fill('siddappa-1234');
  await page.getByLabel('Village', { exact: true }).fill('Narasapura');
  await page.getByLabel('Position on the map').fill('here');
  await see('Write latitude, then a comma, then longitude.');
  await page.getByLabel('Position on the map').fill('13.13, 78.01');
  await page.getByLabel('Nearest hub').selectOption({ index: 1 });
  await press('Save farmer');
  await see('Siddappa H saved.');
  await page.getByPlaceholder('Search name, phone or village').fill('siddappa');
  assert.equal(await page.locator('tbody tr').count(), 1);
  await press('Edit', { exact: true });
  await page.getByLabel('UPI ID').fill('siddappa@upi');
  await press('Save farmer');
  await row('siddappa@upi').waitFor();
});
await check('admin: new accounts are approved', async () => {
  await go('/admin/farmers');
  await page.getByPlaceholder('Search name, phone or village').fill('Lakshmi Devi');
  await row('Lakshmi Devi').getByRole('button', { name: 'Approve' }).click();
  await see('Lakshmi Devi approved.');
  await go('/admin/buyers');
  await page.getByPlaceholder('Search business, phone or address').fill('Malnad');
  await row('Cafe Malnad').getByRole('button', { name: 'Approve' }).click();
  await see('Cafe Malnad approved.');
  await row('Cafe Malnad').getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Position on the map').fill('13.0031, 77.5643');
  await page.getByLabel('Delivered from').selectOption({ index: 1 });
  await press('Save buyer');
  await see('Cafe Malnad saved.');
});
await check('admin: a vehicle and a driver are added, and a login is blocked', async () => {
  await go('/admin/drivers');
  await press('Add vehicle');
  await page.getByLabel('Registration number').fill('ka07zz1234');
  await page.getByLabel('Kind of vehicle').fill('Tata Ace');
  await page.getByLabel('Load limit (kg)').fill('750');
  await page.getByLabel('Ownership').selectOption('own');
  await press('Save vehicle');
  await see('Vehicle KA07ZZ1234 added.');
  await press('Add driver');
  await page.getByLabel('Name', { exact: true }).fill('Mahesh B');
  await page.getByLabel('Phone').fill('9811100004');
  await page.getByLabel('First password').fill('mahesh-1234');
  await page.getByLabel('Driving licence number').fill('KA0720200012345');
  await page.getByLabel('Vehicle').selectOption({ label: await page.locator('option', { hasText: 'KA07ZZ1234' }).innerText() });
  await press('Save driver');
  await see('Mahesh B saved.');
  await row('Mahesh B').getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('This driver can log in').uncheck();
  await press('Save driver');
  await row('Mahesh B').getByText('Login blocked').waitFor();
  const other = await visit();
  await login(other, '9811100004', 'mahesh-1234');
  await other.getByRole('alert').waitFor();
  await other.context().close();
});
await check('admin: rules are saved, wrong ones refused', async () => {
  await go('/admin/settings');
  assert.ok(await button('Save rules').isDisabled());
  await page.getByLabel('A large order starts at (kg)').fill('50');
  await press('Save rules');
  await page.locator('main').getByRole('alert').waitFor();
  await page.reload();
  await page.getByLabel('Waiting time at a farm (minutes)').fill('3');
  await page.getByLabel('Your UPI ID').fill('krishilink@okbank');
  await press('Save rules');
  await see('Rules saved.');
});
await check('admin: a crop is added with its price', async () => {
  await press('Add crop');
  await page.getByLabel('Name in English').fill('Snake Gourd');
  await page.getByLabel('Name in Kannada').fill('ಪಡವಲಕಾಯಿ');
  await page.getByLabel('Group').selectOption('gourds');
  await page.getByLabel('Smallest order (kg)').fill('10');
  await page.getByLabel('Stays fresh (days)').fill('4');
  await page.getByLabel('Lowest price (₹ per kg)').fill('30');
  await page.getByLabel('Highest price (₹ per kg)').fill('20');
  await see('The highest price must not be below the lowest price.');
  await page.getByLabel('Highest price (₹ per kg)').fill('38');
  await dialog().getByRole('button', { name: 'Add crop' }).click();
  await see('Snake Gourd added.');
});
await check('admin: a price is changed with a reason', async () => {
  await go('/admin/pricing');
  await page.locator('main article, main section, main li').first().waitFor();
  const publish = button(/^Publish \d+ suggested price/);
  if (await publish.count()) { await publish.click(); await see(/prices? published\./); }
  await page.locator('main button', { hasText: /^Change$/ }).last().click(); // a crop the model has a price for
  const price = page.getByLabel('Price per kg (₹)');
  const old = Number(await price.inputValue());
  const high = page.getByLabel('Highest shown (₹)');
  await high.fill(String(old + 5));
  await price.fill(String(old + 1));
  await page.getByLabel('Reason for the change').fill('Heavy rain this morning');
  await press('Publish this price');
  await see(/published at .+ per kg/);
  await see(/Heavy rain this morning/);
});
await check('admin: forecasts can be read for each hub', async () => {
  await go('/admin/forecasts');
  const hub = page.getByLabel('Hub', { exact: true });
  await hub.waitFor();
  const table = page.locator('main table').first();
  const seen = new Set();
  for (const option of await hub.locator('option').evaluateAll((all) => all.map((one) => one.value))) {
    await hub.selectOption(option);
    await page.waitForTimeout(500);
    seen.add(await table.innerText());
  }
  assert.ok(seen.size > 1, 'the numbers follow the chosen hub');
});

// ---------- Admin: orders, tables, trips ----------
await check('admin: tables sort, turn pages and export', async () => {
  await go('/admin/farmers');
  await page.locator('tbody tr').first().waitFor();
  const first = () => page.locator('tbody tr').first().innerText();
  await page.locator('th', { hasText: 'Farmer' }).getByRole('button').click();
  const up = await first();
  await page.locator('th', { hasText: 'Farmer' }).getByRole('button').click();
  assert.notEqual(await first(), up);
  const next = button('Next page');
  if (await next.isEnabled()) {
    await next.click();
    await page.getByPlaceholder('Search name, phone or village').fill('Ramesh');
    await row('Ramesh').first().waitFor(); // a shorter list must not leave an empty page
  }
  const [file] = await Promise.all([page.waitForEvent('download'), press('Export CSV')]);
  const text = await readFile(await file.path(), 'utf8');
  assert.ok(text.includes('Ramesh Gowda'));
  assert.equal(text.split('\n').length - 1, await page.locator('tbody tr').count(), 'the file holds what the table shows');
});
await check('admin: an order is confirmed with less, another one cancelled', async () => {
  await go('/admin/orders');
  await page.getByLabel(/Only orders waiting/).check();
  const waiting = await page.locator('tbody tr').count();
  await row('Potato').getByRole('button', { name: 'Confirm' }).click();
  await page.getByLabel(/Confirmed kg of Potato/).fill('50');
  await page.getByLabel('Payment reference').fill('UPI778899001');
  await press('Confirm order');
  await see('It can now be planned under Plan routes.');
  await page.waitForFunction((count) => document.querySelectorAll('tbody tr').length === count, waiting - 1);
  await row('Cabbage').getByRole('button', { name: 'Confirm' }).click();
  await press('Cancel order');
  await press('Yes, cancel this order');
  await see(/Order .+ cancelled\./);
});
await check('admin: a trip is given by hand and cancelled', async () => {
  await go('/admin/dispatch');
  await page.getByText('Ramesh Gowda').first().click();
  await page.locator('summary', { hasText: 'Assign without planning' }).click();
  await page.locator('details').getByLabel('Driver').selectOption({ index: 1 });
  await page.locator('details button').click();
  await see(/Trip with 1 stop given to/);
  await page.getByRole('link', { name: 'See trips' }).click();
  await page.locator('tbody').getByRole('button', { name: 'Open' }).first().click();
  await page.waitForURL('**/admin/trips/*');
  await press('Cancel trip');
  await press('Keep it as it is');
  await press('Cancel trip');
  await dialog().getByRole('button', { name: 'Cancel trip' }).click();
  await dialog().waitFor({ state: 'detached' });
  await see('Cancelled');
  await press('All trips');
});
await check('admin: an unknown trip, hub and page say so', async () => {
  await go('/admin/trips/00000000-0000-4000-8000-000000000000');
  await see('Could not open this trip');
  await go('/admin/hubs/00000000-0000-4000-8000-000000000000');
  await see('Could not load this hub');
  await go('/admin/nothing-here');
  await page.waitForURL('**/admin');
});

// ---------- Driver ----------
const driver = page = await open('driver', PHONE);
await check('driver: duty goes off and on, the name can be changed', async () => {
  const duty = page.getByRole('switch');
  await duty.waitFor();
  if (await duty.getAttribute('aria-checked') === 'true') { await duty.click(); await see('Off duty'); }
  await duty.click();
  await see('On duty');
  await go('/driver/profile');
  await press('Go off duty');
  await press('Go on duty');
  await button('Go off duty').waitFor();
  await press('Change name');
  await page.getByLabel('Name', { exact: true }).fill('Suresh Kumar M');
  await press('Save', { exact: true });
  await page.getByRole('heading', { name: 'Suresh Kumar M' }).waitFor();
});
await check('driver: a stop is skipped after the waiting time of Settings', async () => {
  page = admin;
  await go('/admin/dispatch');
  await page.getByText('Muniyappa K').first().click();
  await page.locator('summary', { hasText: 'Assign without planning' }).click();
  await page.locator('details').getByLabel('Driver').selectOption({ label: await page.locator('details option', { hasText: 'Suresh' }).innerText() });
  await page.locator('details button').click();
  await see(/Trip with 1 stop given to/);
  page = driver;
  await go('/driver');
  await press('Accept');
  await press('Open trip');
  await press('Start trip');
  await page.context().setGeolocation({ latitude: 13.0, longitude: 77.0 });
  await press('I have arrived');
  await page.locator('main').getByRole('alert').waitFor(); // too far away
  page = admin;
  await go('/admin/trips');
  await page.locator('tbody').getByRole('button', { name: 'Open' }).first().click();
  await press('Record the arrival');
  await page.getByLabel('Reason').fill('No GPS signal, confirmed by phone');
  await dialog().getByRole('button', { name: 'Record the arrival' }).click();
  await dialog().waitFor({ state: 'detached' });
  page = driver;
  await page.reload();
  await press('Record the weight');
  await press(/Farmer not there/);
  await see('Please wait at least 3 minutes');
  assert.ok(await button('Skip Stop with Reason').isDisabled());
  await page.clock.install({ time: Date.now() + 4 * 60_000 }); // four minutes later
  await page.clock.resume();
  await button('Skip Stop with Reason').click();
  await page.waitForURL('**/driver/trip/*');
  await see(/skipped/);
  await press('I have reached the hub');
  await press('Finish trip');
  await see('Trip finished');
  await go('/driver/history');
  await see('0/1 stops done');
});

// ---------- Hub staff and transfers ----------
page = admin;
await check('hubs: a mark is saved, filters work', async () => {
  await go('/admin/hubs');
  const line = row('Kolar Village Mini Hub');
  await line.getByRole('button', { name: 'Low Stock' }).first().click();
  await see(/Stock marked as: Low/);
  await press('City', { exact: true });
  await line.waitFor({ state: 'detached' });
  await press('All', { exact: true });
  await page.locator('main select').selectOption('gourds');
  await page.locator('thead', { hasText: 'Snake Gourd' }).waitFor();
  await page.locator('main select').selectOption('all');
});
const staff = page = await open('hub_staff');
await check('hub staff: only their hub, transfers and nothing else', async () => {
  await page.waitForURL('**/admin/hubs');
  await see('Stock at each hub');
  assert.equal(await page.locator('tbody tr').count(), 1);
  assert.deepEqual((await page.locator('aside nav a, aside a').allInnerTexts()).map((text) => text.trim()).filter(Boolean), ['Hubs', 'Transfers']);
  await go('/admin/orders');
  await page.waitForURL('**/admin/hubs');
});
await check('transfers: staff ask, the team approves, a driver brings it, staff weigh it', async () => {
  const mine = await page.locator('tbody tr td p.font-bold').first().innerText();
  page = admin; // another hub gets stock to send
  const other = await page.evaluate(async (mine) => {
    const headers = { Authorization: `Bearer ${localStorage.getItem('krishilink_token')}`, 'content-type': 'application/json' };
    const api = performance.getEntriesByType('resource').map(({ name }) => name).find((name) => name.includes('/api/v1/')).split('/api/v1/')[0] + '/api/v1';
    const hubs = (await (await fetch(`${api}/hubs`)).json()).items;
    const tomato = (await (await fetch(`${api}/crops`)).json()).items.find(({ name_en }) => name_en === 'Tomato');
    const hub = hubs.find(({ name }) => name !== mine);
    await fetch(`${api}/hubs/${hub.id}/stock-adjust`, { method: 'POST', headers, body: JSON.stringify({ crop_id: tomato.id, delta_kg: 400, reason: 'ADJUSTMENT' }) });
    return hub.name;
  }, mine);
  page = staff;
  await page.reload();
  await page.locator('main select').selectOption('fruit_veg');
  const cell = page.locator('tbody tr').first().locator('td').nth(1 + (await page.locator('thead th').allInnerTexts()).slice(1).findIndex((name) => name.trim() === 'Tomato'));
  await cell.getByRole('button', { name: 'Out of Stock' }).click();
  await cell.getByRole('button', { name: /Request/ }).click();
  await dialog().getByRole('button', { name: new RegExp(other) }).click();
  await page.getByLabel('Quantity to Request (kg)').fill('');
  await dialog().getByRole('button', { name: /request/i }).last().click();
  assert.equal(await dialog().getByText('Transfer Requested!').count(), 0, 'an empty weight is not sent');
  await page.getByLabel('Quantity to Request (kg)').fill('80');
  await dialog().getByRole('button', { name: /request/i }).last().click();
  await see('80 kg of Tomato');
  await dialog().getByRole('button', { name: 'Close' }).first().click();
  await page.locator('aside').getByRole('link', { name: 'Transfers' }).click();
  await see(other);
  assert.equal(await button('Approve').count(), 0, 'only the team approves');

  page = admin;
  await go('/admin/transfers');
  await press('Approve');
  await press('Assign Transfer Trip');
  await dialog().locator('select').selectOption({ label: await dialog().locator('option', { hasText: 'Suresh' }).innerText() });
  await press('Confirm', { exact: true });
  await dialog().waitFor({ state: 'detached' });
  await press('Dispatch Transfer');
  await dialog().locator('input').fill('800');
  await press('Confirm', { exact: true });
  await dialog().getByRole('alert').waitFor(); // more than was asked for
  await dialog().locator('input').fill('78');
  await press('Confirm', { exact: true });
  await dialog().waitFor({ state: 'detached' });

  page = driver;
  await go('/driver');
  await press('Open trip');
  await press('Start trip');
  await press('I have reached the hub');
  await button('Finish trip').waitFor();

  page = staff;
  await page.reload();
  await press('Confirm Received at Hub');
  await dialog().locator('input').fill('77.5');
  await press('Confirm', { exact: true });
  await dialog().waitFor({ state: 'detached' });
  await button('Confirm Received at Hub').waitFor({ state: 'detached' });
  page = driver;
  await press('Finish trip');
  await see('Trip finished');
});
page = staff;
await check('hub staff: the password changes and changes back', async () => {
  const change = async (from, to, again = to) => {
    await press('Your account');
    await press('Change password');
    const fields = dialog().locator('input');
    await fields.nth(0).fill(from);
    await fields.nth(1).fill(to);
    await fields.nth(2).fill(again);
  };
  await change(PASSWORD, 'kolar-hub-2026', 'kolar-hub-2027');
  await see('The two passwords are not the same');
  await dialog().getByRole('button', { name: 'Back' }).click();
  await change('wrong-one', 'kolar-hub-2026');
  await dialog().locator('button[type=submit]').click();
  await dialog().getByRole('alert').waitFor();
  await dialog().getByRole('button', { name: 'Back' }).click();
  await change(PASSWORD, 'kolar-hub-2026');
  await dialog().locator('button[type=submit]').click();
  await see('Your password is changed');
  await dialog().getByRole('button', { name: 'Log out' }).click();
  await page.waitForURL('**/auth/login');
  await login(page, PHONES.hub_staff, 'kolar-hub-2026');
  await page.waitForURL('**/admin/hubs');
});

// ---------- Kannada and phones, everywhere ----------
const PAGES = {
  buyer: ['/buyer', '/buyer/cart', '/buyer/orders', '/buyer/account'],
  farmer: ['/farmer', '/farmer/threshold', '/farmer/pickup', '/farmer/payments', '/farmer/profile'],
  driver: ['/driver', '/driver/history', '/driver/profile'],
  admin: ['', '/orders', '/dispatch', '/trips', '/hubs', '/transfers', '/farmers', '/buyers', '/drivers', '/pricing', '/forecasts', '/payments', '/settings'].map((path) => `/admin${path}`),
};
for (const [role, paths] of Object.entries(PAGES)) {
  page = await open(role, PHONE);
  await check(`${role}: every page in Kannada on a phone`, async () => {
    await language();
    for (const path of paths) {
      await go(path);
      await page.waitForTimeout(900);
      const found = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, text: document.body.innerText }));
      assert.ok(found.wide <= 1, `${path} is ${found.wide}px too wide`);
      assert.ok(/[\u0C80-\u0CFF]/.test(found.text), `${path} has Kannada`);
      assert.ok(!/undefined|NaN|Invalid Date|\{\w+\}/.test(found.text), `${path} shows an unfilled text`);
    }
  });
}

await browser.close();
console.log(failed.length ? `\n${passed} fine, ${failed.length} failed:\n- ${failed.join('\n- ')}` : `\nAll ${passed} checks are fine.`);
process.exitCode = failed.length ? 1 : 0;
