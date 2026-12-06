// The 12 required end-to-end tests (plus a few extra), against the built site and the local mock.
import { CONTACT_EMAIL, SITE_URL } from '../../src/config.ts';
import {
  en,
  expect,
  expectSuccess,
  fillFounder,
  fillInvestor,
  form,
  open,
  passTimeCheck,
  test,
  uniqueEmail,
} from './fixtures.ts';
import type { Page } from '@playwright/test';
import { MOCK_PORT } from './ports.ts';

test('1. founder happy path: success shows and the row is saved with src', async ({ page, mock }) => {
  await open(page, '/');
  const email = uniqueEmail('founder');
  await fillFounder(page, {
    name: 'Sara Ahmad',
    business: 'Date Box',
    email,
    whatsapp: '+965 5000 0000',
    stage: 'revenue',
    sector: 'food_beverage',
  });
  await passTimeCheck(page);
  await form(page).submit.click();
  await expectSuccess(page);

  const rows = mock.rows();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    role: 'founder',
    full_name: 'Sara Ahmad',
    business_name: 'Date Box',
    email,
    whatsapp: "'+965 5000 0000", // apostrophe forces text in Sheets (hidden there)
    stage: 'revenue',
    sector: 'food_beverage',
    sector_other: '',
    investor_type: '',
    src: 'direct',
  });
  expect(rows[0].timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+03:00$/);
  expect(rows[0].user_agent).toContain('Mozilla/5.0');
});

test('2. investor happy path from ?src=linkedin: row has src = linkedin', async ({ page, mock }) => {
  await open(page, '/?src=linkedin');
  // src is kept for the whole visit: leave and come back without it.
  await page.getByRole('link', { name: en.footer.privacy, exact: true }).click();
  await page.goto('/');
  const email = uniqueEmail('investor');
  await fillInvestor(page, { name: 'Omar Khalid', email, type: 'family_office' });
  await passTimeCheck(page);
  await form(page).submit.click();
  await expectSuccess(page);

  const rows = mock.rows();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    role: 'investor',
    full_name: 'Omar Khalid',
    business_name: '',
    email,
    whatsapp: '',
    stage: '',
    sector: '',
    investor_type: 'family_office',
    src: 'linkedin',
  });
});

test('3. empty submit shows every error and focuses the first one', async ({ page, mock }) => {
  await open(page, '/');
  const f = form(page);
  await f.submit.click();

  await expect(f.error('full_name')).toHaveText(en.errors.full_name);
  await expect(f.error('business_name')).toHaveText(en.errors.business_name);
  await expect(f.error('email')).toHaveText(en.errors.email);
  await expect(f.error('stage')).toHaveText(en.errors.choose);
  await expect(f.error('sector')).toHaveText(en.errors.choose);
  await expect(f.error('whatsapp')).toBeHidden(); // optional
  await expect(page.locator('.field__error:visible')).toHaveCount(5);

  await expect(f.fullName).toBeFocused();
  await expect(f.fullName).toHaveAttribute('aria-invalid', 'true');
  await expect(f.fullName).toHaveAttribute('aria-describedby', 'full_name-error');

  // Investor: its own three errors.
  await f.roleButton('investor').click();
  await f.submit.click();
  await expect(page.locator('.field__error:visible')).toHaveCount(3);
  await expect(f.error('investor_type')).toHaveText(en.errors.choose);

  // A bad WhatsApp number is caught too; fixing a field clears its error on blur.
  await f.whatsapp.fill('12');
  await f.fullName.fill('Omar');
  await f.whatsapp.focus();
  await expect(f.error('full_name')).toBeHidden();
  await f.fullName.focus();
  await expect(f.error('whatsapp')).toHaveText(en.errors.whatsapp);

  expect(mock.posts).toBe(0);
});

test('3b. with errors showing, a mouse click right after typing still selects the radio', async ({ page }) => {
  // Errors above the radio disappear on blur; that must not move the radio mid-click.
  await open(page, '/');
  const f = form(page);
  await f.submit.click();
  await f.fullName.fill('Sara');
  await f.businessName.fill('Date Box');
  await f.email.fill('sara@example.com');
  await f.radio(en.form.stages.idea).click();
  await expect(f.radio(en.form.stages.idea)).toBeChecked();
  await expect(f.error('full_name')).toBeHidden();
  await expect(f.error('stage')).toBeHidden();
});

test('4. sector "Other" shows and requires "Your sector"', async ({ page, mock }) => {
  await open(page, '/');
  const f = form(page);
  await expect(f.sectorOther).toBeHidden();
  await fillFounder(page, { sector: 'other' });
  await expect(f.sectorOther).toBeVisible();

  await passTimeCheck(page);
  await f.submit.click();
  await expect(f.error('sector_other')).toHaveText(en.errors.sector_other);
  await expect(f.sectorOther).toBeFocused();
  expect(mock.posts).toBe(0);

  // Picking another sector hides it again; back to Other and fill it in.
  await f.sector.selectOption('health');
  await expect(f.sectorOther).toBeHidden();
  await f.sector.selectOption('other');
  await f.sectorOther.fill('Logistics');
  await f.submit.click();
  await expectSuccess(page);
  expect(mock.rows()[0]).toMatchObject({ sector: 'other', sector_other: 'Logistics' });
});

test('5. honeypot filled: success shown, nothing sent, no row', async ({ page, mock }) => {
  await open(page, '/');
  await fillFounder(page);
  await form(page).honeypot.fill('https://spam.example', { force: true });
  await passTimeCheck(page);
  await form(page).submit.click();
  await expectSuccess(page);
  expect(mock.posts).toBe(0);
  expect(mock.rows()).toHaveLength(0);
});

test('5b. honeypot gives browser autofill nothing to match', async ({ page }) => {
  await open(page, '/');
  const trap = form(page).honeypot;
  const id = (await trap.getAttribute('id')) ?? '';
  const name = (await trap.getAttribute('name')) ?? '';
  const label = (await page.locator(`label[for="${id}"]`).textContent()) ?? '';
  expect(id).not.toBe('');
  expect(name).not.toBe('');
  expect(label.trim()).toBe(en.form.honeypotLabel);
  for (const text of [id, name, label]) {
    expect(text).not.toMatch(/company|organi[sz]ation|website|url|name|email|phone/i);
  }
  await expect(trap).toHaveAttribute('autocomplete', 'off');
  await expect(trap).toHaveAttribute('tabindex', '-1');
});

test('6. submit in under 3 seconds: success shown, nothing sent, no row', async ({ page, mock }) => {
  await page.goto('/'); // real clock
  await fillFounder(page);
  const elapsed = await page.evaluate(() => performance.now());
  expect(elapsed).toBeLessThan(3000);
  await form(page).submit.click();
  await expectSuccess(page);
  expect(mock.posts).toBe(0);
  expect(mock.rows()).toHaveLength(0);
});

test('7. double-click submit: one request, one row', async ({ page, mock }) => {
  await open(page, '/');
  await fillFounder(page);
  await passTimeCheck(page);
  const f = form(page);
  await f.submit.dblclick();
  await expect(f.submit).toBeDisabled();
  await expect(f.submit).toHaveText(en.form.sending);
  await expectSuccess(page);
  expect(mock.posts).toBe(1);
  expect(mock.rows()).toHaveLength(1);
});

test('7b. role can not change while a submit is in flight', async ({ page, mock }) => {
  await open(page, '/');
  await fillFounder(page);
  await passTimeCheck(page);
  const f = form(page);
  await f.submit.click();
  await expect(f.submit).toHaveText(en.form.sending);
  await page.getByRole('link', { name: en.hero.investorCta }).click();
  await expect(f.roleButton('founder')).toHaveAttribute('aria-pressed', 'true');
  await expectSuccess(page);
  expect(mock.rows()[0].role).toBe('founder');
});

test('8. same email + role twice: one row', async ({ page, mock }) => {
  const email = uniqueEmail('twice');
  for (let visit = 0; visit < 2; visit++) {
    await open(page, '/');
    await fillFounder(page, { email, name: visit === 0 ? 'First Try' : 'Second Try' });
    await passTimeCheck(page);
    await form(page).submit.click();
    await expectSuccess(page);
  }
  expect(mock.posts).toBe(2);
  const rows = mock.rows();
  expect(rows).toHaveLength(1);
  expect(rows[0].full_name).toBe('First Try');
});

test('9. mock endpoint stopped: error shows and typed values are kept', async ({ page, mock }) => {
  await open(page, '/');
  const email = uniqueEmail('offline');
  await fillFounder(page, { name: 'Kept Name', business: 'Kept Co', email, whatsapp: '+965 5000 0000', sector: 'other', sectorOther: 'Kept sector' });
  await passTimeCheck(page);
  await mock.stop();

  const f = form(page);
  await f.submit.click();
  await expect(f.sendError).toHaveText(`Something went wrong. Please try again, or email ${CONTACT_EMAIL}.`);
  await expect(f.sendError.getByRole('link', { name: CONTACT_EMAIL })).toHaveAttribute('href', `mailto:${CONTACT_EMAIL}`);
  await expect(f.root).toBeVisible();
  await expect(f.submit).toBeEnabled();
  await expect(f.submit).toHaveText(en.form.submit.founder);

  await expect(f.fullName).toHaveValue('Kept Name');
  await expect(f.businessName).toHaveValue('Kept Co');
  await expect(f.email).toHaveValue(email);
  await expect(f.whatsapp).toHaveValue('+965 5000 0000');
  await expect(f.radio(en.form.stages.registered)).toBeChecked();
  await expect(f.sector).toHaveValue('other');
  await expect(f.sectorOther).toHaveValue('Kept sector');

  // Back online: trying again works.
  await mock.start();
  await f.submit.click();
  await expectSuccess(page);
  expect(mock.rows()).toHaveLength(1);
});

test('10. each hero button selects the right role', async ({ page }) => {
  await open(page, '/');
  const f = form(page);

  await page.getByRole('link', { name: en.hero.investorCta }).click();
  await expect(f.roleButton('investor')).toHaveAttribute('aria-pressed', 'true');
  await expect(f.roleButton('founder')).toHaveAttribute('aria-pressed', 'false');
  await expect(f.radio(en.form.investorTypes.angel)).toBeVisible();
  await expect(f.businessName).toBeHidden();
  await expect(f.submit).toHaveText(en.form.submit.investor);
  await expect(f.fullName).toBeFocused();
  await expect(f.fullName).toBeInViewport();

  await page.getByRole('link', { name: en.hero.founderCta }).click();
  await expect(f.roleButton('founder')).toHaveAttribute('aria-pressed', 'true');
  await expect(f.roleButton('investor')).toHaveAttribute('aria-pressed', 'false');
  await expect(f.businessName).toBeVisible();
  await expect(f.radio(en.form.investorTypes.angel)).toBeHidden();
  await expect(f.submit).toHaveText(en.form.submit.founder);
  await expect(f.fullName).toBeFocused();
});

test('10b. hero buttons work with reduced motion too', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/');
  await page.getByRole('link', { name: en.hero.investorCta }).click();
  await expect(form(page).roleButton('investor')).toHaveAttribute('aria-pressed', 'true');
  await expect(form(page).fullName).toBeFocused();
  await expect(form(page).fullName).toBeInViewport();
});

test('11. noindex on every page; og:image is an absolute URL', async ({ page }) => {
  for (const path of ['/', '/privacy/', '/this-page-does-not-exist']) {
    await page.goto(path);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
    const og = await page.locator('meta[property="og:image"]').getAttribute('content');
    expect(og).toBe(`${SITE_URL}/og.png`);
    expect(new URL(og ?? '').protocol).toBe('https:');
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0B0B0D');
  }
  await page.goto('/');
  await expect(page).toHaveTitle(en.meta.homeTitle);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', `${SITE_URL}/`);

  const robots = await page.request.get('/robots.txt');
  expect(await robots.text()).toMatch(/User-agent: \*\s+Allow: \//);
});

test('11b. 404 page', async ({ page }) => {
  const response = await page.goto('/this-page-does-not-exist');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(en.notFound.title);
  await page.getByRole('link', { name: en.notFound.back }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('12. keyboard: Tab moves through the whole form in order', async ({ page }) => {
  await open(page, '/');
  const f = form(page);

  const tabOrder = async (steps: number) => {
    const seen: string[] = [];
    for (let i = 0; i < steps; i++) {
      seen.push(
        await page.evaluate(() => {
          const el = document.activeElement as HTMLElement & { name?: string; value?: string };
          if (el.dataset.role) return `role:${el.dataset.role}`;
          if (el.getAttribute('type') === 'radio') return `radio:${el.name}`;
          if (el.id) return el.id;
          if (el.tagName === 'A') return `link:${el.textContent?.trim()}`;
          if (el.getAttribute('type') === 'submit') return 'submit';
          return el.tagName.toLowerCase();
        }),
      );
      await page.keyboard.press('Tab');
    }
    return seen;
  };

  // Founder (with "Other" sector so "Your sector" shows).
  await f.sector.selectOption('other');
  await f.roleButton('founder').focus();
  expect(await tabOrder(11)).toEqual([
    'role:founder',
    'role:investor',
    'full_name',
    'business_name',
    'email',
    'whatsapp',
    'radio:stage',
    'sector',
    'sector_other',
    `link:${en.form.privacyLink}`,
    'submit',
  ]);

  // Switch role with the keyboard, then check the investor order.
  await f.roleButton('investor').focus();
  await page.keyboard.press('Space');
  await expect(f.roleButton('investor')).toHaveAttribute('aria-pressed', 'true');
  await f.roleButton('founder').focus();
  expect(await tabOrder(8)).toEqual([
    'role:founder',
    'role:investor',
    'full_name',
    'email',
    'whatsapp',
    'radio:investor_type',
    `link:${en.form.privacyLink}`,
    'submit',
  ]);

  // Arrow keys pick within a radio group.
  await f.radio(en.form.investorTypes.angel).focus();
  await page.keyboard.press('ArrowDown');
  await expect(f.radio(en.form.investorTypes.family_office)).toBeChecked();
});

/** Collects CSP violations from the first byte (init scripts are not subject to the page's CSP). */
async function watchCsp(page: Page) {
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

const VIDEO_PATH = '/video/walkthrough.mp4';
const POSTER_PATH = '/video/walkthrough-poster.jpg';
const walkthroughVideo = (page: Page) => page.getByLabel(en.walkthrough.videoLabel);
const box = async (page: Page) => (await walkthroughVideo(page).boundingBox())!;

test('13. Content-Security-Policy: every page works with no violations', async ({ page, mock }) => {
  const { violations, cspConsoleErrors } = await watchCsp(page);

  for (const path of ['/privacy/', '/no-such-page/']) {
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    expect(await violations(), path).toEqual([]);
  }

  await open(page, '/');
  const policy = (await page.locator('meta[http-equiv="content-security-policy"]').getAttribute('content')) ?? '';
  expect(policy).toContain(`connect-src http://127.0.0.1:${MOCK_PORT} https://script.googleusercontent.com;`);
  expect(policy).not.toContain('unsafe-inline');

  // Self-hosted fonts load under the policy.
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replaceAll('"', ''));
  });
  expect(loaded).toEqual(expect.arrayContaining(['Inter Variable', 'Space Grotesk Variable']));

  // The form script runs and the signup reaches the endpoint through the policy.
  await fillFounder(page, { email: uniqueEmail('csp') });
  await passTimeCheck(page);
  await form(page).submit.click();
  await expectSuccess(page);
  expect(mock.rows()).toHaveLength(1);

  expect(await violations()).toEqual([]);
  expect(cspConsoleErrors()).toEqual([]);
});

test('13b. Content-Security-Policy: the walkthrough poster and video load and play', async ({ page }) => {
  const { violations, cspConsoleErrors } = await watchCsp(page);
  const videoStatuses: number[] = [];
  page.on('response', (r) => {
    if (new URL(r.url()).pathname === VIDEO_PATH) videoStatuses.push(r.status());
  });
  const poster = page.waitForResponse((r) => new URL(r.url()).pathname === POSTER_PATH);

  await page.goto('/');
  expect((await poster).status()).toBe(200);
  const video = walkthroughVideo(page);
  await video.scrollIntoViewIfNeeded();
  const before = await box(page);

  // preload="none": nothing of the video downloads until someone presses play.
  expect(videoStatuses).toEqual([]);

  // Muted only so the test browser lets it start without a real tap.
  await video.evaluate((v: HTMLVideoElement) => {
    v.muted = true;
    return v.play();
  });
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.5);
  expect(await video.evaluate((v: HTMLVideoElement) => v.error)).toBeNull();
  expect(videoStatuses.length).toBeGreaterThan(0);
  expect(videoStatuses.every((s) => s === 200 || s === 206)).toBe(true);

  // The 9:16 box was there before loading, so playing moves nothing.
  expect(await box(page)).toEqual(before);

  expect(await violations()).toEqual([]);
  expect(cspConsoleErrors()).toEqual([]);
});

test('14. walkthrough: between the points and the form, set up right, 9:16 at every width', async ({ page }) => {
  await page.goto('/');
  const sections = await page.evaluate(() => [...document.querySelectorAll('main section')].map((s) => s.classList[0]));
  expect(sections).toEqual(['hero', 'points', 'walkthrough', 'join']);

  await expect(page.getByRole('heading', { level: 2, name: en.walkthrough.title })).toBeVisible();
  await expect(page.getByText(en.walkthrough.note, { exact: true })).toBeVisible();

  const video = walkthroughVideo(page);
  expect(
    await video.evaluate((v: HTMLVideoElement) => ({
      tag: v.tagName,
      controls: v.controls,
      playsInline: v.playsInline,
      preload: v.getAttribute('preload'),
      autoplay: v.autoplay,
      muted: v.muted || v.defaultMuted,
      loop: v.loop,
      src: new URL(v.src).pathname,
      poster: new URL(v.poster).pathname,
    })),
  ).toEqual({
    tag: 'VIDEO',
    controls: true,
    playsInline: true,
    preload: 'none',
    autoplay: false,
    muted: false,
    loop: false,
    src: VIDEO_PATH,
    poster: POSTER_PATH,
  });

  // The files are there, with the right types.
  for (const [path, type] of [
    [VIDEO_PATH, 'video/mp4'],
    [POSTER_PATH, 'image/jpeg'],
  ]) {
    const res = await page.request.get(path);
    expect(res.status(), path).toBe(200);
    expect(res.headers()['content-type'], path).toContain(type);
  }

  // Phone: the full column (390 minus 20px padding each side). Desktop: about 360px, centred.
  for (const [viewport, width] of [
    [{ width: 390, height: 844 }, 350],
    [{ width: 1280, height: 800 }, 360],
  ] as const) {
    await page.setViewportSize(viewport);
    const b = await box(page);
    expect(b.width, `width at ${viewport.width}`).toBeCloseTo(width, 0);
    expect(b.height / b.width, `9:16 at ${viewport.width}`).toBeCloseTo(16 / 9, 2);
    expect(b.x + b.width / 2, `centred at ${viewport.width}`).toBeCloseTo(viewport.width / 2, 0);
  }
});
