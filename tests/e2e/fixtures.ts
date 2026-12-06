// Shared test setup: one local mock per run (the real Code.gs behind it), a fresh CSV per test,
// and helpers to fill the form.
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { test as base, expect, type Page } from '@playwright/test';
import { MIN_FILL_MS } from '../../src/config.ts';
import { en } from '../../src/content/en.ts';
import { parseCsv } from '../../scripts/gas-harness.mjs';
import { startMock } from '../../scripts/mock-endpoint.mjs';
import { MOCK_PORT } from './ports.ts';

export { expect, en };

const CSV_PATH = 'test-results/e2e-mock-signups.csv';
/** Long enough to see "Sending…" and to double-click while a request is in flight. */
const MOCK_DELAY_MS = 400;

type Mock = Awaited<ReturnType<typeof startMock>>;

/** Lets a test stop the mock (test 9) and have it back for the next test. */
export class MockControl {
  private mock: Mock | undefined;
  private postsBefore = 0;

  async start() {
    if (!this.mock) {
      this.mock = await startMock({ port: MOCK_PORT, csvPath: CSV_PATH, quiet: true, delayMs: MOCK_DELAY_MS });
    }
  }

  async stop() {
    await this.mock?.close();
    this.mock = undefined;
  }

  /** Clears saved rows and the request count for a new test. */
  reset() {
    rmSync(CSV_PATH, { force: true });
    this.postsBefore = this.mock?.stats.posts ?? 0;
  }

  /** POST requests that reached the mock during this test. */
  get posts() {
    return (this.mock?.stats.posts ?? 0) - this.postsBefore;
  }

  /** Saved signups (header row removed), as objects keyed by column name. */
  rows(): Record<string, string>[] {
    if (!existsSync(CSV_PATH)) return [];
    const [header, ...rows] = parseCsv(readFileSync(CSV_PATH, 'utf8'));
    return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
  }
}

export const test = base.extend<{ mock: MockControl }, { mockWorker: MockControl }>({
  mockWorker: [
    async ({}, use) => {
      const control = new MockControl();
      await control.start();
      await use(control);
      await control.stop();
    },
    { scope: 'worker' },
  ],
  // Auto: every test gets a running mock and an empty CSV, even if it doesn't ask for `mock`.
  mock: [
    async ({ mockWorker }, use) => {
      await mockWorker.start(); // In case a previous test stopped it.
      mockWorker.reset();
      await use(mockWorker);
      await mockWorker.start();
    },
    { auto: true },
  ],
});

// ---------- Page helpers ----------

/** Collects CSP violations from the first byte (init scripts are not subject to the page's CSP). */
export async function watchCsp(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { cspViolations: string[] }).cspViolations = seen;
    document.addEventListener('securitypolicyviolation', (e) => seen.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  const consoleErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  return {
    violations: () => page.evaluate(() => (window as unknown as { cspViolations: string[] }).cspViolations),
    cspConsoleErrors: () => consoleErrors.filter((t) => /content security policy/i.test(t)),
  };
}

/** Opens a page with a controllable clock, so tests can pass the 3-second check instantly. */
export async function open(page: Page, path = '/') {
  await page.clock.install();
  return page.goto(path);
}

/** Moves the page clock past MIN_FILL_MS. */
export async function passTimeCheck(page: Page) {
  await page.clock.fastForward(MIN_FILL_MS + 1000);
}

export const uniqueEmail = (tag: string) => `${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;

export const form = (page: Page) => {
  const f = en.form;
  return {
    root: page.locator('#signup'),
    submit: page.locator('#signup button[type="submit"]'),
    roleButton: (role: 'founder' | 'investor') => page.locator(`#signup [data-role="${role}"]`),
    fullName: page.getByLabel(f.labels.full_name),
    businessName: page.getByLabel(f.labels.business_name),
    email: page.getByLabel(f.labels.email, { exact: true }),
    whatsapp: page.getByLabel(f.labels.whatsapp),
    sector: page.getByLabel(f.labels.sector, { exact: true }),
    sectorOther: page.getByLabel(f.labels.sector_other),
    radio: (label: string) => page.getByRole('radio', { name: label, exact: true }),
    error: (field: string) => page.locator(`#${field}-error`),
    sendError: page.locator('[data-send-error]'),
    honeypot: page.locator('#hp_ref'),
  };
};

export interface FounderData {
  name?: string;
  business?: string;
  email?: string;
  whatsapp?: string;
  stage?: keyof typeof en.form.stages;
  sector?: keyof typeof en.form.sectors;
  sectorOther?: string;
}

export async function fillFounder(page: Page, data: FounderData = {}) {
  const f = form(page);
  await f.roleButton('founder').click();
  await f.fullName.fill(data.name ?? 'Test Founder');
  await f.businessName.fill(data.business ?? 'Test Company');
  await f.email.fill(data.email ?? uniqueEmail('founder'));
  if (data.whatsapp !== undefined) await f.whatsapp.fill(data.whatsapp);
  await f.radio(en.form.stages[data.stage ?? 'registered']).check();
  await f.sector.selectOption(data.sector ?? 'tech_apps');
  if (data.sectorOther !== undefined) await f.sectorOther.fill(data.sectorOther);
}

export interface InvestorData {
  name?: string;
  email?: string;
  whatsapp?: string;
  type?: keyof typeof en.form.investorTypes;
}

export async function fillInvestor(page: Page, data: InvestorData = {}) {
  const f = form(page);
  await f.roleButton('investor').click();
  await f.fullName.fill(data.name ?? 'Test Investor');
  await f.email.fill(data.email ?? uniqueEmail('investor'));
  if (data.whatsapp !== undefined) await f.whatsapp.fill(data.whatsapp);
  await f.radio(en.form.investorTypes[data.type ?? 'angel']).check();
}

export async function expectSuccess(page: Page) {
  const title = page.getByRole('heading', { name: en.success.title });
  await expect(title).toBeVisible();
  await expect(title).toBeFocused();
  await expect(form(page).root).toBeHidden();
}
