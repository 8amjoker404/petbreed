import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const envFile = fs.readFileSync(path.join(root, 'backend/.env'), 'utf8');
function envValue(name: string) {
  const match = envFile.match(new RegExp(`^${name}=(.*)$`, 'm'));
  if (!match) throw new Error(`Missing ${name}`);
  return match[1].trim();
}

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const photo = path.join(root, 'frontend/e2e/animal.png');
fs.writeFileSync(photo, png);

function stamp() {
  return `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

async function confirmationCode(email: string) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const list = await fetch('http://127.0.0.1:8025/api/v1/messages').then((response) => response.json());
    const messages = list.messages || list;
    for (const message of messages) {
      const full = await fetch(`http://127.0.0.1:8025/api/v1/message/${message.ID}`).then((response) => response.json());
      const body = `${full.Text || ''} ${full.HTML || ''}`;
      const recipients = JSON.stringify(full.To || message.To || '');
      if (!recipients.toLowerCase().includes(email.toLowerCase()) && !body.toLowerCase().includes(email.toLowerCase())) continue;
      const code = body.match(/\b(\d{6})\b/);
      if (code) return code[1];
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('The confirmation email did not arrive.');
}

async function pick(page: Page, combobox: Locator, option: string) {
  await combobox.click();
  const search = page.getByRole('textbox', { name: 'Search options' });
  if (await search.count() && await search.isVisible()) await search.fill(option);
  await page.getByRole('option', { name: option, exact: true }).click();
}

async function register(page: Page, name: string, returnTo = '/animals') {
  const email = `buyer-${stamp()}@petlov.test`;
  const password = 'Petlov-buyer-2026';
  await page.goto(`/register?returnTo=${encodeURIComponent(returnTo)}`);
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Create a password').fill(password);
  await pick(page, page.getByLabel('Country'), 'United States');
  await page.getByRole('button', { name: 'Create my account' }).click();
  await expect(page.getByRole('heading', { name: 'Confirm your email' })).toBeVisible();
  const code = await confirmationCode(email);
  await page.getByLabel('Confirmation code').fill(code);
  await page.getByRole('button', { name: 'Confirm email' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(new RegExp(returnTo.split('?')[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  return { email, password };
}

async function signIn(page: Page, email: string, password: string, returnTo = '/account') {
  await page.goto(`/login?returnTo=${encodeURIComponent(returnTo)}`);
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(new RegExp(returnTo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').split('?')[0]));
}

async function createGenuineListing(page: Page, name: string) {
  await page.goto('/admin#platform-inventory');
  const inventory = page.locator('#platform-inventory');
  await pick(page, inventory.getByLabel('Species'), 'Mongolian gerbil');
  await inventory.getByLabel("Animal's actual name").fill(name);
  await inventory.getByLabel('Listing title').fill(`${name} · Mongolian gerbil`);
  await inventory.getByLabel('Short description').fill(`${name} is a male Mongolian gerbil kept as a companion.`);
  await inventory.getByLabel('Full description').fill(`${name} was supplied with a recorded birth date, sex and asking price.`);
  await pick(page, inventory.locator('[data-select="sex"]'), 'Male');
  await inventory.locator('input[name="dateOfBirth"]').fill('2025-06-01');
  await inventory.getByLabel('City / collection location').fill('Austin');
  await inventory.getByLabel('Asking price (actual listing price)').fill('40.00');
  await inventory.getByRole('button', { name: 'Create animal listing' }).click();
  await expect(inventory.getByText('Animal record saved')).toBeVisible();
  await inventory.locator('input[type="file"]').setInputFiles(photo);
  await inventory.getByRole('button', { name: 'Upload photograph' }).click();
  await expect(inventory.getByText('Photograph saved')).toBeVisible();
  await inventory.getByRole('button', { name: 'Publish listing' }).click();
  await expect(inventory.getByText('Listing published')).toBeVisible();
  const row = inventory.locator('article.row', { hasText: name });
  const href = await row.getByRole('link', { name: 'Open listing' }).getAttribute('href');
  if (!href) throw new Error('The new listing has no public page.');
  return href;
}

async function pay(page: Page, amount: string, status: 'full' | 'short') {
  const intentId = page.url().split('/').pop()?.split('?')[0];
  const sent = status === 'full' ? amount : (Number(amount) / 2).toFixed(8);
  const payload = {
    id: `evt-${stamp()}`,
    intentId,
    cryptoAmount: sent,
    confirmations: 1,
    txReference: `tx-${stamp()}`,
  };
  const raw = JSON.stringify(payload);
  const signature = crypto.createHmac('sha256', envValue('SANDBOX_WEBHOOK_SECRET')).update(raw).digest('hex');
  const response = await fetch(`${process.env.PETLOV_API_ORIGIN}/api/v1/payments/webhooks/sandbox`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-petlov-signature': signature },
    body: raw,
  });
  if (!response.ok) throw new Error(`Webhook ${response.status}: ${await response.text()}`);
  return payload.id;
}

async function checkout(page: Page) {
  const open = page.getByRole('button', { name: 'Prepare for purchase' });
  await expect(open).toBeVisible();
  await open.click();
  const purchase = page.locator('#purchase');
  await expect(purchase).toBeVisible();
  const evidence = page.locator('#purchase textarea[name$="-evidence"]');
  const count = await evidence.count();
  for (let index = 0; index < count; index += 1) await evidence.nth(index).fill('Suitable housing is already in place.');
  await page.getByRole('button', { name: /Continue to payment/ }).click();
  await expect(page).toHaveURL(/\/checkout\/animal\//);
  await page.getByLabel('Recipient').fill('Browser Buyer');
  await page.getByLabel('Street address').fill('12 Oak Street');
  await page.getByLabel('City').fill('Portland');
  await page.getByLabel('Postal code').fill('97201');
  await page.getByRole('button', { name: /Continue to secure checkout/ }).click();
  await expect(page).toHaveURL(/\/payments\//);
  const text = await page.locator('.payment-send-amount strong').innerText();
  const amount = text.split(' ')[0];
  return amount;
}

test('guests can buy a genuine animal and manage inventory', async ({ browser }) => {
  const failures: string[] = [];
  function watch(page: Page) {
    page.on('pageerror', (error) => failures.push(error.message));
    page.on('response', (response) => {
      if (response.status() >= 500) failures.push(`${response.status()} ${response.url()}`);
    });
  }

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mobilePage = await mobile.newPage();
  watch(mobilePage);
  await mobilePage.goto('/animals');
  await expect(mobilePage.getByRole('heading', { name: 'Available animals' })).toBeVisible();
  const mobileOverflow = await mobilePage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(mobileOverflow).toBeLessThanOrEqual(1);
  await mobile.close();

  const guest = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await guest.newPage();
  watch(page);
  await page.goto('/animals');
  await expect(page.getByText(/\d+ on this page/)).toBeVisible();
  await page.getByRole('button', { name: 'Next page →' }).click();
  await expect(page).toHaveURL(/offset=48/);
  await page.getByRole('button', { name: '← Previous page' }).click();
  await expect(page).toHaveURL(/offset=0/);
  const species = page.locator('form.animal-search-form [data-select="species"]');
  await species.getByRole('combobox').click();
  await page.getByRole('textbox', { name: 'Search options' }).fill('gerbil');
  await page.getByRole('option', { name: 'Mongolian gerbil' }).waitFor();
  await page.keyboard.press('Escape');
  await page.goto('/animals?species=gerbil&sex=female');
  await expect(page).toHaveURL(/species=gerbil/);
  await expect(page).toHaveURL(/sex=female/);
  await expect(species).toHaveAttribute('data-value', 'gerbil');
  const sex = page.locator('form.animal-search-form [data-select="sex"]');
  await expect(sex).toBeVisible();
  await expect(sex).toHaveAttribute('data-value', 'female');
  const sample = page.locator('.cards a').first();
  await sample.click();
  await expect(page.locator('.animal-profile-hero-photo img')).toBeVisible();
  await expect(page.locator('.animal-platform-detail-row').getByText('Asking price')).toBeVisible();
  const sampleUrl = page.url();
  await page.getByRole('button', { name: 'Continue to checkout' }).click();
  await expect(page).toHaveURL(/\/login\?returnTo=/);
  expect(page.url()).toContain('checkout%3D1');

  const returnTo = new URL(page.url()).searchParams.get('returnTo') || '/animals';
  const buyer = await register(page, 'Nora Hale', returnTo);
  await expect(page).toHaveURL(/checkout=1/);
  await expect(page.locator('#purchase')).toBeVisible();
  const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(desktopOverflow).toBeLessThanOrEqual(1);

  const admin = await browser.newContext();
  const desk = await admin.newPage();
  watch(desk);
  await signIn(desk, envValue('ADMIN_EMAIL'), envValue('ADMIN_PASSWORD'), '/admin');
  const purchasePath = await createGenuineListing(desk, `Nim ${stamp()}`);
  const shortPath = await createGenuineListing(desk, `Pip ${stamp()}`);
  const managedPath = await createGenuineListing(desk, `Wren ${stamp()}`);

  await page.goto(purchasePath);
  await expect(page.getByText('Available', { exact: true })).toBeVisible();
  const amount = await checkout(page);
  await expect(page.getByRole('heading', { name: 'Awaiting payment' })).toBeVisible();
  const eventId = await pay(page, amount, 'full');
  await expect(page.getByRole('heading', { name: 'Payment received' })).toBeVisible();
  const duplicate = await fetch(`${process.env.PETLOV_API_ORIGIN}/api/v1/payments/webhooks/sandbox`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-petlov-signature': crypto.createHmac('sha256', envValue('SANDBOX_WEBHOOK_SECRET')).update(JSON.stringify({
        id: eventId, intentId: page.url().split('/').pop(), cryptoAmount: amount, confirmations: 1,
      })).digest('hex'),
    },
    body: JSON.stringify({ id: eventId, intentId: page.url().split('/').pop(), cryptoAmount: amount, confirmations: 1 }),
  });
  expect(duplicate.ok).toBeTruthy();
  await page.getByRole('link', { name: 'View your orders' }).click();
  await expect(page.getByRole('heading', { name: 'Orders', exact: true })).toBeVisible();
  await expect(page.getByText('paid').first()).toBeVisible();

  await desk.goto('/admin#orders');
  await expect(desk.locator('#orders').getByText('paid', { exact: true }).first()).toBeVisible();

  const other = await browser.newContext();
  const rival = await other.newPage();
  watch(rival);
  await register(rival, 'Ida Moss');
  await rival.goto(purchasePath);
  await expect(rival.getByText('That listing is not available.')).toBeVisible();
  await other.close();

  await page.goto(shortPath);
  const shortAmount = await checkout(page);
  await pay(page, shortAmount, 'short');
  await expect(page.getByRole('heading', { name: 'Payment is short' })).toBeVisible();
  await pay(page, shortAmount, 'full');
  await expect(page.getByRole('heading', { name: 'Payment received' })).toBeVisible();

  await desk.goto('/admin#platform-inventory');
  const managedName = managedPath.split('/').pop();
  const managedRow = desk.locator('article.row', { has: desk.locator(`a[href="${managedPath}"]`) });
  await managedRow.getByRole('button', { name: 'Pause' }).click();
  await expect(managedRow).toContainText('paused');
  await managedRow.locator('input[name="price"]').fill('45.00');
  await managedRow.getByRole('button', { name: 'Save price' }).click();
  await expect(managedRow.getByText('USD 45.00')).toBeVisible();
  await managedRow.getByRole('button', { name: 'Withdraw' }).click();
  await expect(managedRow).toContainText('withdrawn');
  await page.goto(managedPath);
  await expect(page.getByText('That listing is not available.')).toBeVisible();
  void managedName;

  const seller = await browser.newContext();
  const sell = await seller.newPage();
  watch(sell);
  const sellerAccount = await register(sell, 'Leah Quinn');
  await sell.goto('/sell');
  await sell.getByLabel('Business name').fill(`Quinn Gerbils ${stamp()}`);
  await sell.getByLabel('City').first().fill('Denver');
  await pick(sell, sell.locator('[data-select="country"]'), 'United States');
  await sell.getByRole('button', { name: 'Save business' }).click();
  await expect(sell.getByText('The business is saved')).toBeVisible();
  await pick(sell, sell.locator('form').filter({ has: sell.getByRole('button', { name: 'Save draft' }) }).locator('[data-select="species"]'), 'Mongolian gerbil');
  await sell.locator('input[name="animal"]').fill('Moss');
  await sell.locator('input[name="title"]').fill('Moss · Mongolian gerbil');
  await sell.locator('textarea[name="summary"]').fill('Moss is a female gerbil offered by Quinn Gerbils.');
  await sell.locator('input[name="city"]').last().fill('Denver');
  await sell.locator('input[name="price"]').fill('36');
  await sell.getByRole('button', { name: 'Save draft' }).click();
  await sell.locator('input[type="file"]').setInputFiles(photo);
  await sell.getByRole('button', { name: 'Upload' }).click();
  await expect(sell.getByText('Received.')).toBeVisible();
  await sell.getByRole('button', { name: 'Submit animal for review' }).click();
  await expect(sell.getByText('Submitted for review')).toBeVisible();
  await desk.goto('/admin');
  await desk.locator('article.row', { hasText: 'Moss' }).getByRole('button', { name: 'Approve' }).click();
  await sell.reload();
  await sell.getByRole('button', { name: 'Publish' }).click();
  await expect(sell.getByText('published')).toBeVisible();
  await sell.getByRole('button', { name: 'Pause' }).click();
  await expect(sell.getByText('paused')).toBeVisible();
  await sell.getByRole('button', { name: 'Withdraw' }).click();
  await expect(sell.getByText('withdrawn')).toBeVisible();
  void sellerAccount;

  const listingId = sampleUrl.split('/').pop();
  const reserved = await page.evaluate(async (id) => {
    const refresh = await fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'include', headers: { 'x-petlov-client': 'web' } });
    const session = await refresh.json();
    const response = await fetch(`/api/v1/listings/${id}/reserve`, {
      method: 'POST', credentials: 'include',
      headers: { 'x-petlov-client': 'web', authorization: `Bearer ${session.accessToken}` },
    });
    return response.status;
  }, listingId);
  expect(reserved).toBe(201);
  await fetch(`${process.env.PETLOV_API_ORIGIN}/api/v1/health`);
  const expired = await new Promise<number>((resolve, reject) => {
    const child = spawn('node', ['-e', `
      const { query } = require('./src/config/db');
      const { expireReservations } = require('./src/workers/index');
      (async () => {
        await query("UPDATE animal_reservations SET expires_at = DATE_SUB(CURRENT_TIMESTAMP(3), INTERVAL 1 MINUTE) WHERE status = 'active'");
        const count = await expireReservations();
        console.log(String(count));
        process.exit(0);
      })().catch((error) => { console.error(error && error.stack ? error.stack : error); process.exit(1); });
    `], {
      cwd: path.join(root, 'backend'),
      env: { ...process.env, DATABASE_URL: process.env.PETLOV_BROWSER_DATABASE_URL },
    });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { out += chunk; });
    child.on('exit', (code) => {
      const numbers = [...out.matchAll(/(?:^|\n)(\d+)\s*(?:\n|$)/g)];
      if (code !== 0 || !numbers.length) reject(new Error(out));
      else resolve(Number(numbers[numbers.length - 1][1]));
    });
  });
  expect(expired).toBeGreaterThan(0);
  await page.goto(sampleUrl);
  await expect(page.getByText('Available', { exact: true })).toBeVisible();

  expect(failures).toEqual([]);
  await guest.close();
  await admin.close();
  await seller.close();
});
