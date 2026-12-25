/**
 * One order from farm to payment, through the real screens of all four portals.
 *
 * Needs the app running with fresh sample data (see README) and Google Chrome.
 *   node e2e/journey.mjs [folder for screenshots]
 */
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { passwordOf, PHONES as SAMPLE } from './logins.mjs';

const SITE = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = process.argv[2];
const PHONES = { ...SAMPLE };
const PHONE_SIZE = { width: 390, height: 844 };
const VEMGAL = { latitude: 13.1672, longitude: 78.0821 };
const SUGATUR = { latitude: 13.1755, longitude: 78.1512 };
const HSR = { latitude: 12.9116, longitude: 77.6389 };

const browser = await chromium.launch({ channel: 'chrome' });
const problems = [];
let step = 0;

async function open(role, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['geolocation'], geolocation: VEMGAL, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(8_000);
  page.setDefaultNavigationTimeout(30_000); // the first page load after a start is slow
  page.on('pageerror', (error) => problems.push(`${role}: ${error.message}`));
  page.on('console', (message) => {
    if (message.text().startsWith('Screen failed')) problems.push(`${role}: ${message.text()}`);
  });
  page.on('response', (response) => {
    if (response.status() >= 400 && response.url().includes('/api/')) problems.push(`${role}: ${response.status()} ${response.url()}`);
  });
  await page.goto(`${SITE}/auth/login`);
  await page.locator('input[type=tel]').fill(PHONES[role]);
  await page.locator('input[type=password]').fill(passwordOf(PHONES[role]));
  await page.locator('form button[type=submit]').click();
  await page.waitForURL(`**/${role}`);
  return page;
}

async function done(page, name) {
  step += 1;
  console.log(`${step}. ${name}`);
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (extra > 1) problems.push(`"${name}" is ${extra}px wider than the screen`);
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${String(step).padStart(2, '0')}-${name.replace(/\W+/g, '-')}.png` });
}

const amount = (text) => Number(text.replace(/[^\d.]/g, ''));

try {
  const [buyer, farmer, driver, admin] = await Promise.all([
    open('buyer'), open('farmer', { viewport: PHONE_SIZE }), open('driver', { viewport: PHONE_SIZE }), open('admin'),
  ]);

  // Money settings: buyers need somewhere to pay, and the farmer needs somewhere to be paid
  await admin.goto(`${SITE}/admin/settings`);
  await admin.getByLabel('Your UPI ID').fill('krishilink@okbank');
  await admin.getByRole('button', { name: 'Save rules' }).click();
  await admin.getByText('Rules saved').waitFor();
  await farmer.goto(`${SITE}/farmer/profile`);
  await farmer.getByRole('button', { name: 'Edit details' }).click();
  await farmer.getByLabel(/UPI/).fill('ramesh@okbank');
  await farmer.getByRole('dialog').getByRole('button', { name: /save/i }).click();
  await farmer.getByText('ramesh@okbank').waitFor();
  await done(farmer, 'farmer adds a UPI ID');

  // The buyer orders 40 kg of tomato and sees the same total before and after ordering
  await buyer.goto(`${SITE}/buyer`);
  await buyer.getByRole('heading', { name: 'Tomato', exact: true }).first().click();
  await buyer.waitForURL('**/buyer/crop/**');
  await buyer.locator('main button', { hasText: /add/i }).first().click();
  await buyer.goto(`${SITE}/buyer/cart`);
  const quantity = buyer.locator('main ul li').first();
  await quantity.getByLabel('Quantity in kg').fill('40');
  await quantity.getByLabel('Quantity in kg').press('Enter');
  await buyer.locator('main dl').last().getByText('40 kg × ₹9').waitFor(); // the fee for an order under 100 kg
  await done(buyer, 'buyer fills the basket');
  await buyer.getByRole('button', { name: 'Review order' }).click();
  const shown = amount(await buyer.locator('dl').last().locator('dd').last().innerText());
  await buyer.getByRole('button', { name: /place order|confirm/i }).click();
  await buyer.getByText('Order sent').waitFor();
  await buyer.getByText('krishilink@okbank').waitFor();
  const charged = amount(await buyer.locator('p', { hasText: /^Total/ }).last().innerText());
  assert.equal(charged, shown, 'the buyer is charged the price shown');
  await done(buyer, 'buyer places the order');
  await buyer.getByRole('button', { name: 'View this order' }).click();
  await buyer.waitForURL('**/buyer/orders/*');
  const orderId = buyer.url().split('/').pop();

  // The team plans the collection from two farms and gives it to a driver
  await admin.goto(`${SITE}/admin/dispatch`);
  await admin.getByText('Ramesh Gowda').click();
  await admin.getByText('Muniyappa K').click();
  await admin.getByLabel('Bring to hub').selectOption({ label: 'Kolar Village Mini Hub' });
  await admin.getByRole('button', { name: /Plan routes/ }).click();
  const giveCollection = admin.getByRole('button', { name: /^Give to/ });
  await giveCollection.first().waitFor({ timeout: 45_000 });
  await done(admin, 'admin plans the collection');
  assert.equal(await giveCollection.count(), 1, 'one vehicle is enough for two small farms');
  const collector = (await giveCollection.innerText()).replace('Give to ', '').trim();
  await giveCollection.click();
  await admin.getByText(/Trip with 2 stops given to/).waitFor();

  // Whoever got the route does the collection
  const collecting = collector.startsWith('Suresh') ? driver : await (async () => {
    PHONES.driver = '9876543207';
    return open('driver', { viewport: PHONE_SIZE });
  })();
  await farmer.goto(`${SITE}/farmer/pickup`);
  await farmer.getByText(new RegExp(collector)).first().waitFor();
  await done(farmer, 'farmer sees the pickup');

  await collecting.goto(`${SITE}/driver`);
  await collecting.locator('main a, main button', { hasText: /open|view|start/i }).last().click();
  await collecting.waitForURL('**/driver/trip/*');
  const tripUrl = collecting.url();
  await collecting.getByRole('button', { name: 'Start trip' }).click();
  const farms = { 'Ramesh Gowda': VEMGAL, 'Muniyappa K': SUGATUR };
  await collecting.getByRole('button', { name: 'I have arrived' }).waitFor(); // the stops are on the page now
  const listed = await collecting.locator('main').innerText();
  const order = Object.keys(farms).sort((a, b) => listed.indexOf(a) - listed.indexOf(b));
  for (let stop = 0; stop < 2; stop += 1) {
    await collecting.context().setGeolocation(farms[order[stop]]);
    // The second farm has no network: arrival and weight wait on the phone
    if (stop === 1) await collecting.context().setOffline(true);
    await collecting.getByRole('button', { name: 'I have arrived' }).click();
    await collecting.getByRole('button', { name: 'Record the weight' }).click();
    const expected = amount((await collecting.getByText(/Farmer expected/).innerText()));
    await collecting.locator('main input').first().fill(String(expected));
    await collecting.locator('input[type=checkbox]').check();
    if (stop === 0) await done(collecting, 'driver weighs the harvest');
    await collecting.getByRole('button', { name: /Save weight/ }).click();
    await collecting.waitForURL(tripUrl);
    if (stop === 1) {
      const saved = collecting.getByText('3 saved on this phone, waiting to send');
      await saved.waitFor();
      await done(collecting, 'driver works without a network');
      await collecting.context().setOffline(false);
      await saved.waitFor({ state: 'detached' });
      // The farm must not look unfinished while the server's trip catches up
      if (await collecting.getByRole('button', { name: 'I have arrived' }).count()) throw new Error('A finished farm asks for the arrival again');
    }
  }
  await collecting.getByRole('button', { name: 'I have reached the hub' }).click();
  await collecting.getByText('after the hub staff record the weight').waitFor();

  // Hub staff weigh both crops; a little is rejected
  await admin.goto(`${SITE}/admin/hubs`);
  await admin.getByText('Kolar Village Mini Hub').first().click();
  const form = admin.locator('main form');
  const trips = form.locator('select').first();
  await trips.locator('option').nth(1).waitFor({ state: 'attached' });
  await trips.selectOption({ index: 1 });
  for (const [crop, kg] of [['Tomato', 180], ['French Beans', 60]]) {
    await form.locator('select').nth(1).selectOption({ label: crop });
    await admin.getByLabel('Measured total (kg)').fill(String(kg));
    await admin.getByLabel('Grade A (kg)').fill(String(kg - 5));
    await admin.getByLabel('Grade B (kg)').fill('3');
    await admin.getByLabel('Rejected (kg)').fill('2');
    await admin.getByRole('button', { name: 'Save hub weight' }).click();
    await admin.waitForResponse((response) => response.url().includes('/inbound-trips'));
  }
  await done(admin, 'hub weighs the load');
  await collecting.reload();
  await collecting.getByRole('button', { name: 'Finish trip' }).click();
  await collecting.getByText('Trip finished').waitFor();

  // Payment arrives, the order is confirmed, planned and delivered
  await admin.goto(`${SITE}/admin/orders`);
  await admin.getByPlaceholder(/Search buyer/).fill(orderId);
  await admin.getByRole('button', { name: 'Confirm', exact: true }).click();
  await admin.getByLabel('Payment reference').fill('UPI402211887766');
  await done(admin, 'admin confirms the order');
  await admin.getByRole('button', { name: 'Confirm order' }).click();
  await admin.getByText(/It can now be planned/).waitFor();

  await admin.goto(`${SITE}/admin/dispatch`);
  await admin.getByRole('tab', { name: /Deliver to buyers/ }).click();
  await admin.getByRole('button', { name: 'Select all' }).click();
  await admin.getByLabel('Load at hub').selectOption({ label: 'Kolar Village Mini Hub' });
  await admin.getByLabel('Leave after').fill('05:00');
  await admin.getByRole('button', { name: /Plan routes/ }).click();
  const giveDelivery = admin.getByRole('button', { name: /^Give to/ });
  await giveDelivery.first().waitFor({ timeout: 45_000 });
  const deliverer = (await giveDelivery.innerText()).replace('Give to ', '').trim();
  await done(admin, 'admin plans the delivery');
  await giveDelivery.click();
  await admin.getByText(/Trip with 1 stop given to/).waitFor();

  let delivering = collecting;
  if (deliverer !== collector) {
    PHONES.driver = deliverer.startsWith('Suresh') ? '9876543203' : '9876543207';
    delivering = await open('driver', { viewport: PHONE_SIZE });
  }
  await delivering.context().setGeolocation(HSR);
  await delivering.goto(`${SITE}/driver`);
  await delivering.locator('main a, main button', { hasText: /open|view|start/i }).last().click();
  await delivering.getByRole('button', { name: 'Start trip' }).click();
  await delivering.getByRole('button', { name: 'I have arrived' }).click();
  await delivering.getByRole('button', { name: 'Record the delivery' }).click();

  await buyer.reload();
  await buyer.getByRole('button', { name: 'Show my code' }).click();
  const code = await buyer.locator('p.font-mono', { hasText: /^\d{4}$/ }).innerText();
  await done(buyer, 'buyer shows the delivery code');
  // The kitchen sends 2 of the 40 kg back, so a twentieth of the bill is returned
  await delivering.getByLabel('Returned').fill('2');
  await delivering.getByLabel('Reason for return').fill('Damaged');
  await delivering.locator('main input[inputmode=numeric]').first().click();
  await delivering.keyboard.type(code);
  await done(delivering, 'driver delivers with the code');
  await delivering.getByRole('button', { name: 'Confirm delivery' }).click();
  await delivering.getByRole('button', { name: 'Finish trip' }).click();
  await delivering.getByText('Trip finished').waitFor();
  await buyer.reload();
  await buyer.getByText('Delivered').first().waitFor();
  const refund = amount(await buyer.getByText(/will be returned to you/).innerText());
  const newTotal = amount(await buyer.locator('p', { hasText: /^Total/ }).last().innerText());
  assert.equal(refund, Math.round(charged * 5) / 100, 'the buyer gets back the share of the returned kg');
  assert.equal(Math.round((newTotal + refund) * 100), Math.round(charged * 100), 'bill and refund add up to what was paid');
  await done(buyer, 'buyer sees the refund');

  // The farmer is paid for the accepted weight
  await admin.goto(`${SITE}/admin/payments`);
  const tomorrow = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date(Date.now() + 86_400_000));
  await admin.getByLabel('Collection day').fill(tomorrow);
  await admin.getByRole('button', { name: 'Work out payments' }).click();
  const row = admin.locator('tbody tr', { hasText: 'Ramesh Gowda' });
  await row.getByRole('button', { name: 'Approve' }).click();
  await row.getByRole('button', { name: 'Pay' }).click();
  await admin.getByLabel(/Reference number/).fill('UTR998877665544');
  await admin.getByRole('button', { name: 'Mark as paid' }).click();
  await admin.getByText(/Payment to Ramesh Gowda recorded/).waitFor();
  await done(admin, 'admin records the payout');

  // The buyer gets the money for the returned kg back
  await admin.getByRole('button', { name: 'Refund', exact: true }).click();
  await admin.getByLabel(/Refund reference/).fill('UTR112233445566');
  await done(admin, 'admin sends the refund');
  await admin.getByRole('button', { name: 'Mark as sent' }).click();
  await admin.getByText(/Refund to .+ recorded/).waitFor();
  await admin.getByText('Every refund has been sent').waitFor();
  await done(admin, 'refund list after sending');
  await buyer.reload();
  await buyer.getByText(/was returned to you/).waitFor();
  await buyer.getByText('UTR112233445566').waitFor();
  await farmer.goto(`${SITE}/farmer/payments`);
  await farmer.getByRole('button', { name: /178 kg accepted/ }).click();
  await farmer.getByText('UTR998877665544').waitFor();
  await done(farmer, 'farmer sees the money');
  await farmer.keyboard.press('Escape');

  // A farmer adds a new crop. Buyers can order it only after the team has set its price
  await farmer.goto(`${SITE}/farmer`);
  await farmer.getByRole('button', { name: 'Other crop' }).click();
  await farmer.getByLabel('Name in English').fill('Ivy Gourd');
  await farmer.getByLabel('Usual price from').fill('30');
  await farmer.getByLabel('up to').fill('44');
  await farmer.getByRole('button', { name: /count the crates/ }).click();
  await farmer.getByText('no price yet').first().waitFor();
  await done(farmer, 'farmer adds a new crop');
  await farmer.keyboard.press('Escape');
  await buyer.goto(`${SITE}/buyer`);
  await buyer.getByRole('heading', { name: 'Ivy Gourd', exact: true }).first().click();
  await buyer.getByText('You can order once it is').waitFor();
  await admin.goto(`${SITE}/admin/pricing`);
  await admin.getByText(/Ramesh Gowda suggests/).waitFor();
  await done(admin, 'admin sees the new crop');
  await admin.getByRole('button', { name: 'Set price: Ivy Gourd' }).click();
  await admin.getByLabel('Price per kg').fill('35');
  await done(admin, 'admin sets the first price');
  await admin.getByRole('button', { name: 'Publish this price' }).click();
  await admin.getByText('Ivy Gourd published at ₹35.00 per kg.').waitFor();
  await admin.getByRole('button', { name: 'Change: Ivy Gourd' }).waitFor();
  await buyer.reload();
  await buyer.getByText('Fixed when you order').waitFor();

  await admin.goto(`${SITE}/admin`);
  await admin.getByText('Weighed at farms').waitFor();
  await done(admin, 'control tower after the journey');
  await farmer.getByRole('button', { name: /log out/i }).first().click();
  await farmer.waitForURL('**/auth/login');

  assert.deepEqual(problems, [], 'no script errors and no failed requests');
  console.log('The whole journey works.');
} catch (error) {
  for (const [index, page] of browser.contexts().flatMap((context) => context.pages()).entries()) {
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/failed-${index}.png` }).catch(() => {});
    console.log(index, page.url());
  }
  console.log(problems);
  throw error;
} finally {
  await browser.close();
}
