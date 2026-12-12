import { expect, test, type Locator, type Page } from '@playwright/test';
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

async function fillDelivery(page: Page) {
  await page.getByLabel('Recipient').fill('Browser Buyer');
  await page.getByLabel('Street address').fill('12 Oak Street');
  await page.getByLabel('City').fill('Portland');
  await page.getByLabel('Postal code').fill('97201');
}

async function pick(page: Page, combobox: Locator, option: string) {
  await combobox.click();
  const search = page.getByRole('textbox', { name: 'Search options' });
  if (await search.count() && await search.isVisible()) await search.fill(option);
  await page.getByRole('option', { name: option, exact: true }).click();
}

async function register(page: Page, name: string, returnTo: string) {
  const email = `shop-${stamp()}@petlov.test`;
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
}

async function pay(page: Page) {
  const intentId = page.url().split('/').pop()?.split('?')[0];
  const text = await page.locator('.payment-send-amount strong').innerText();
  const amount = text.split(' ')[0];
  const payload = { id: `evt-${stamp()}`, intentId, cryptoAmount: amount, confirmations: 1, txReference: `tx-${stamp()}` };
  const raw = JSON.stringify(payload);
  const signature = crypto.createHmac('sha256', envValue('SANDBOX_WEBHOOK_SECRET')).update(raw).digest('hex');
  const response = await fetch(`${process.env.PETLOV_API_ORIGIN}/api/v1/payments/webhooks/sandbox`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-petlov-signature': signature },
    body: raw,
  });
  if (!response.ok) throw new Error(`Webhook ${response.status}: ${await response.text()}`);
}

async function stock(page: Page, slug: string) {
  await page.goto(`/shop/${slug}`);
  const label = page.locator('.supply-price small');
  await expect(label).toBeVisible();
  return label.innerText();
}

test('customers can save supplies, buy a kit, and add or skip animal supplies', async ({ browser }) => {
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mobilePage = await mobile.newPage();
  await mobilePage.goto('/shop/browser-steel-bowl');
  await expect(mobilePage.getByRole('heading', { name: 'Browser steel bowl' })).toBeVisible();
  const overflow = await mobilePage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await mobile.close();

  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await register(page, 'Ada Quinn', '/shop/browser-steel-bowl');
  await expect(page.getByRole('heading', { name: 'Browser steel bowl' })).toBeVisible();
  await expect(page.getByText('40 available in demonstration stock')).toBeVisible();

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'Saved items, 1' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('link', { name: 'Saved items, 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove from saved' }).click();
  await expect(page.getByRole('link', { name: 'Saved items, 0' })).toBeVisible();

  await page.getByLabel('Quantity').fill('2');
  await page.getByRole('button', { name: 'Add to basket' }).click();
  await expect(page.getByRole('link', { name: 'Basket, 2 items' })).toBeVisible();
  await page.getByRole('link', { name: 'Basket, 2 items' }).click();
  await expect(page.getByRole('heading', { name: 'Basket' })).toBeVisible();
  await expect(page.getByText('Browser steel bowl')).toBeVisible();
  await page.getByRole('button', { name: 'Increase quantity' }).click();
  await expect(page.locator('.basket-controls')).toContainText('3');
  await expect(page.locator('.basket-controls')).toContainText('42.00');
  await page.goto('/shop');
  await expect(page.getByRole('link', { name: 'Basket, 3 items' })).toBeVisible();
  await page.goto('/account/cart');
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByText('Your bag is empty')).toBeVisible();
  await page.goto('/shop');
  await expect(page.getByRole('link', { name: 'Basket, 0 items' })).toBeVisible();

  await page.goto('/shop/browser-small-pet-kit');
  await expect(page.getByRole('heading', { name: 'Browser small pet kit' })).toBeVisible();
  await page.getByRole('button', { name: 'Add to basket' }).click();
  await page.getByRole('link', { name: 'View basket' }).click();
  await expect(page.getByText('Amount due')).toBeVisible();
  await expect(page.locator('.row').filter({ hasText: 'Amount due' })).toContainText('34.00');
  await fillDelivery(page);
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page).toHaveURL(/\/payments\//);
  await expect(page.locator('.payment-amount-panel strong')).toContainText('34.00');
  await pay(page);
  await expect(page.getByRole('heading', { name: 'Payment received' })).toBeVisible();
  await expect(await stock(page, 'browser-steel-bowl')).toContain('39 available');
  await expect(await stock(page, 'browser-sipper-bottle')).toContain('39 available');
  await expect(await stock(page, 'browser-small-pet-kit')).toContain('19 available');

  await page.goto('/shop/browser-sipper-bottle');
  await page.getByRole('button', { name: 'Add to basket' }).click();
  await page.getByRole('link', { name: 'View basket' }).click();
  await fillDelivery(page);
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page.locator('.payment-amount-panel strong')).toContainText('20.00');
  await pay(page);
  await expect(page.getByRole('heading', { name: 'Payment received' })).toBeVisible();
  await expect(await stock(page, 'browser-sipper-bottle')).toContain('38 available');

  await page.goto('/animals');
  await page.locator('.cards a', { hasText: 'Fern' }).nth(0).click();
  await page.getByRole('button', { name: 'Prepare for purchase' }).click();
  await page.getByRole('checkbox', { name: /Browser sipper bottle/ }).check();
  await page.getByRole('button', { name: /Continue to payment/ }).click();
  await expect(page).toHaveURL(/\/checkout\/animal\//);
  await expect(page.getByText('Browser sipper bottle')).toBeVisible();
  await expect(page.locator('.checkout-line').filter({ hasText: 'Amount due' })).toContainText('45.00');
  await fillDelivery(page);
  await page.getByRole('button', { name: /Continue to secure checkout/ }).click();
  await expect(page.locator('.payment-amount-panel strong')).toContainText('45.00');
  await pay(page);
  await expect(page.getByRole('heading', { name: 'Payment received' })).toBeVisible();
  await expect(await stock(page, 'browser-sipper-bottle')).toContain('37 available');

  await page.goto('/animals');
  await page.locator('.cards a', { hasText: 'Fern' }).nth(1).click();
  await page.getByRole('button', { name: 'Prepare for purchase' }).click();
  await page.getByRole('button', { name: /Continue to payment/ }).click();
  await expect(page).toHaveURL(/\/checkout\/animal\//);
  await expect(page.getByText('Browser sipper bottle')).toHaveCount(0);
  await expect(page.locator('.checkout-line').filter({ hasText: 'Amount due' })).toContainText('25.00');
  await fillDelivery(page);
  await page.getByRole('button', { name: /Continue to secure checkout/ }).click();
  await expect(page.locator('.payment-amount-panel strong')).toContainText('25.00');

  await page.goto('/animals');
  await page.locator('.cards a', { hasText: 'Fern' }).nth(2).click();
  const cancelledUrl = page.url();
  await page.getByRole('button', { name: 'Prepare for purchase' }).click();
  await page.getByRole('button', { name: /Continue to payment/ }).click();
  await page.getByRole('button', { name: 'Cancel reservation and return' }).click();
  await expect(page).toHaveURL(cancelledUrl);
  await expect(page.getByText('Available', { exact: true })).toBeVisible();

  const reserved = await page.evaluate(async (id) => {
    const refresh = await fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'include', headers: { 'x-petlov-client': 'web' } });
    const session = await refresh.json();
    const response = await fetch(`/api/v1/listings/${id}/reserve`, {
      method: 'POST', credentials: 'include',
      headers: { 'x-petlov-client': 'web', authorization: `Bearer ${session.accessToken}` },
    });
    return response.status;
  }, cancelledUrl.split('/').pop());
  expect(reserved).toBe(201);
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
    `], { cwd: path.join(root, 'backend'), env: { ...process.env, DATABASE_URL: process.env.PETLOV_BROWSER_DATABASE_URL } });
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
  await page.goto(cancelledUrl);
  await expect(page.getByText('Available', { exact: true })).toBeVisible();
  await context.close();
});
