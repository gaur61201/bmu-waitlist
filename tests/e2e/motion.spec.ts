// Motion: the hero sequence, scroll reveals and their safety net, the sticky header bar, the ticker,
// form and success details, reduced motion, layout shift, and the Content-Security-Policy with
// motion on. The config defaults to reduced motion; this file turns motion on unless it says so.
import type { Page } from '@playwright/test';
import { en, expect, expectSuccess, fillFounder, form, open, passTimeCheck, test, uniqueEmail, watchCsp } from './fixtures.ts';

test.use({ reducedMotion: 'no-preference' });

/** Everything that moves in or rises: if any of it is not fully there, a visitor can't see it all. */
const MOVING =
  '[data-reveal], .word__inner, .hero .gold-line, .hero__sub, .hero__actions > *, .hero__note, .success__body, .success__share';

/**
 * Elements from MOVING (inside scope, outside hidden parts) that a visitor can't fully see yet:
 * not opaque, or still moved or scaled. Within 1% opacity and half a pixel counts as there (the
 * easing has a long, invisible tail, which a busy test machine can still be in).
 */
const notFullyShown = (page: Page, scope = 'body') =>
  page.evaluate(
    ([scope, selector]) => {
      const inPlace = (transform: string) => {
        if (transform === 'none') return true;
        const m = transform.match(/^matrix\((.+)\)$/)?.[1].split(',').map(Number);
        if (!m) return false;
        const [a, b, c, d, e, f] = m;
        const near = (x: number, to: number, by: number) => Math.abs(x - to) < by;
        return near(a, 1, 0.002) && near(d, 1, 0.002) && near(b, 0, 0.002) && near(c, 0, 0.002) && near(e, 0, 0.5) && near(f, 0, 0.5);
      };
      return [...document.querySelector(scope)!.querySelectorAll<HTMLElement>(selector)]
        .filter((el) => !el.closest('[hidden]'))
        .map((el) => {
          const style = getComputedStyle(el);
          const name = el.classList.contains('word__inner') ? `word "${el.textContent}"` : `${el.tagName} .${el.className}`;
          return { name, opacity: style.opacity, transform: style.transform };
        })
        .filter((s) => Number(s.opacity) < 0.99 || !inPlace(s.transform));
    },
    [scope, MOVING],
  );

/** Scrolls down a screen at a time, like a quick visitor, to the bottom. */
async function scrollThrough(page: Page, pauseMs = 120) {
  const { total, step } = await page.evaluate(() => ({
    total: document.documentElement.scrollHeight,
    step: Math.round(window.innerHeight * 0.7),
  }));
  for (let y = step; y < total + step; y += step) {
    await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
    await page.waitForTimeout(pauseMs);
  }
}

/** Waits until `ms` after the page first appeared (first contentful paint). */
async function waitSinceFirstPaint(page: Page, ms: number) {
  await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length > 0);
  const left = await page.evaluate(
    (ms) => ms - (performance.now() - performance.getEntriesByName('first-contentful-paint')[0].startTime),
    ms,
  );
  if (left > 0) await page.waitForTimeout(left);
}

test('M1. motion on: scrolled through in the first seconds, everything is fully shown 3 s after load', async ({ page }) => {
  await page.goto('/');
  // Before scrolling, content further down is still waiting for its reveal.
  expect((await notFullyShown(page)).some((s) => s.name.startsWith('DIV .walkthrough__player'))).toBe(true);

  await scrollThrough(page);
  await waitSinceFirstPaint(page, 3000);
  expect(await notFullyShown(page)).toEqual([]);
  await expect(page.locator('html')).toHaveClass(/motion-ready/);
});

test('M1b. motion on, script fails: the CSS safety net shows everything by 3 s without scrolling', async ({ page }) => {
  // Change one byte of the inline motion script: its hash no longer matches, so the
  // Content-Security-Policy blocks it, exactly like a script that never runs.
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch();
      let html = await response.text();
      const at = html.indexOf('motion-ready');
      const open = '<script type="module">';
      const start = html.lastIndexOf(open, at);
      expect(at > 0 && start > 0, 'found the inline motion script').toBe(true);
      html = `${html.slice(0, start)}${open}/* changed */${html.slice(start + open.length)}`;
      await route.fulfill({ response, body: html });
    },
  );
  const blocked: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /content security policy/i.test(msg.text())) blocked.push(msg.text());
  });

  await page.goto('/');
  // Every reveal waits on the safety net: it starts at 2 s and takes 0.5 s, so all is shown by 2.5 s.
  const nets = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => (a as CSSAnimation).animationName === 'reveal-fallback')
      .map((a) => {
        const { delay, duration } = a.effect!.getTiming();
        return `${delay}+${duration}`;
      }),
  );
  expect(nets.length).toBeGreaterThanOrEqual(await page.locator('[data-reveal]').count());
  expect(new Set(nets)).toEqual(new Set(['2000+500']));

  await waitSinceFirstPaint(page, 3000);
  expect(await notFullyShown(page)).toEqual([]);
  await expect(page.locator('html')).not.toHaveClass(/motion-ready/); // the script really did not run
  expect(blocked.length).toBeGreaterThan(0);
});

for (const { width, height } of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test.describe(`layout shift ${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    test('M2. stays under 0.1 with motion on: load, scroll to the bottom, switch role', async ({ page }) => {
      await page.addInitScript(() => {
        const w = window as unknown as { cls: number };
        w.cls = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) {
            if (!entry.hadRecentInput) w.cls += entry.value;
          }
        }).observe({ type: 'layout-shift', buffered: true });
      });
      await page.goto('/');
      await page.waitForTimeout(1500); // the hero sequence
      await page.mouse.move(width / 2, height / 2);
      for (let i = 0; i < 40; i++) {
        await page.mouse.wheel(0, 250);
        await page.waitForTimeout(60);
      }
      await form(page).roleButton('investor').click();
      await form(page).roleButton('founder').click();
      await page.waitForTimeout(1000);
      const cls = await page.evaluate(() => (window as unknown as { cls: number }).cls);
      console.log(`CLS ${width}x${height}: ${cls.toFixed(4)}`);
      expect(cls).toBeLessThan(0.1);
    });
  });
}

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('M3. everything is there at once and nothing moves', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    // Straight away, without scrolling or waiting.
    expect(await notFullyShown(page)).toEqual([]);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);

    // The ticker is one static line: the copy that makes the loop is not shown.
    await expect(page.locator('.ticker__list').first()).toBeVisible();
    await expect(page.locator('.ticker__list[aria-hidden="true"]')).toBeHidden();
    await expect(page.locator('.ticker__item').first()).toBeInViewport();
    await expect(page.locator('[data-ticker-toggle]')).toBeHidden(); // nothing moves, nothing to pause

    // Still nothing moves after scrolling, switching role and an empty submit.
    await scrollThrough(page, 50);
    expect(await notFullyShown(page)).toEqual([]);
    await form(page).roleButton('investor').click();
    await form(page).submit.click();
    await expect(form(page).error('full_name')).toBeVisible();
    await expect(page.locator('.is-shaking')).toHaveCount(0);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });
});

for (const motion of ['no-preference', 'reduce'] as const) {
  test.describe(`sticky header bar (${motion})`, () => {
    test.use({ reducedMotion: motion });

    test('M4. shows once the hero buttons are scrolled past; its button selects Founder and scrolls to the form', async ({ page }) => {
      await page.goto('/');
      const f = form(page);
      const bar = page.locator('[data-sticky-bar]');
      const cta = bar.getByRole('link', { name: en.header.stickyCta });
      const isInert = () => bar.evaluate((el) => (el as HTMLElement).inert);
      const ctaOpacity = () => cta.evaluate((el) => getComputedStyle(el).opacity);

      // At the top: hidden above the screen and out of the tab order.
      await expect(bar).not.toHaveClass(/is-shown/);
      expect(await isInert()).toBe(true);
      await expect(cta).not.toBeInViewport();

      // Hero buttons just above the screen: the bar and its button slide in.
      await page.evaluate(() => {
        const bottom = document.querySelector('.hero__actions')!.getBoundingClientRect().bottom + window.scrollY;
        window.scrollTo({ top: bottom + 10, behavior: 'instant' });
      });
      await expect(bar).toHaveClass(/is-shown/);
      expect(await isInert()).toBe(false);
      await expect(cta).toBeInViewport();
      await expect.poll(ctaOpacity).toBe('1');

      // Investor picked first, so we can see the bar's button switch it back to Founder.
      await f.roleButton('investor').click();
      await expect(f.roleButton('investor')).toHaveAttribute('aria-pressed', 'true');
      await cta.click();
      await expect(f.roleButton('founder')).toHaveAttribute('aria-pressed', 'true');
      await expect(f.submit).toHaveText(en.form.submit.founder);
      await expect(f.fullName).toBeFocused();
      await expect(f.fullName).toBeInViewport();
      // Not hidden behind the bar once the scroll has settled.
      await expect
        .poll(async () => {
          const [field, barBox] = await Promise.all([f.fullName.boundingBox(), bar.boundingBox()]);
          return field && barBox ? field.y - (barBox.y + barBox.height) : -1;
        })
        .toBeGreaterThan(0);
      await expect(page.locator('#join-title')).toBeInViewport();

      // Back up to the hero: the bar slides away and leaves the tab order.
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await expect(bar).not.toHaveClass(/is-shown/);
      expect(await isInert()).toBe(true);
      await expect(cta).not.toBeInViewport();
    });
  });
}

test.describe('Content-Security-Policy, motion on (desktop, for the hover effects)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('M5. no violations through a whole visit with every effect playing', async ({ page, mock }) => {
    const { violations, cspConsoleErrors } = await watchCsp(page);
    await open(page, '/');
    const f = form(page);

    // Card spotlight: CSS variables written through the CSSOM, which the policy allows.
    const card = page.locator('.point').nth(1);
    await card.scrollIntoViewIfNeeded();
    await card.hover({ position: { x: 40, y: 40 } });
    await card.hover({ position: { x: 120, y: 80 } });
    await expect.poll(() => card.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--spot-x'))).toMatch(/^1(19|20|21)px$/);

    // Button shine on hover, scroll reveals, the video, role switch, errors and a real signup.
    await page.getByRole('link', { name: en.hero.founderCta }).hover();
    await scrollThrough(page);
    await f.roleButton('investor').click();
    await f.roleButton('founder').click();
    await f.submit.click();
    await expect(f.error('full_name')).toBeVisible();
    await fillFounder(page, { email: uniqueEmail('csp-motion') });
    await passTimeCheck(page);
    await f.submit.click();
    await expectSuccess(page);
    expect(mock.rows()).toHaveLength(1);
    await page.waitForTimeout(1600); // the success sequence

    expect(await violations()).toEqual([]);
    expect(cspConsoleErrors()).toEqual([]);
  });
});

const tickerParts = (page: Page) => {
  const ticker = page.locator('[data-ticker]');
  return {
    ticker,
    pauseButton: ticker.getByRole('button', { name: en.ticker.pause, exact: true }),
    playButton: ticker.getByRole('button', { name: en.ticker.play, exact: true }),
    playState: () => ticker.locator('.ticker__track').evaluate((el) => getComputedStyle(el).animationPlayState),
  };
};

test('M6. ticker: moves; pauses under the mouse and off screen; the loop copy is hidden from screen readers', async ({ page }) => {
  await page.goto('/');
  const { ticker, playState } = tickerParts(page);

  await expect(ticker.getByRole('list', { name: en.ticker.label })).toBeVisible();
  await expect(ticker.locator('.ticker__list').nth(1)).toHaveAttribute('aria-hidden', 'true');
  const names = await ticker.getByRole('listitem').allTextContents(); // aria-hidden copy not included
  expect(names).toEqual(
    Object.entries(en.form.sectors)
      .filter(([key]) => key !== 'other')
      .map(([, name]) => name),
  );

  await expect.poll(playState).toBe('running');
  await ticker.hover();
  await expect.poll(playState).toBe('paused');
  await page.mouse.move(5, 5);
  await expect.poll(playState).toBe('running');
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await expect.poll(playState).toBe('paused');
});

test('M6b. ticker: the whole strip is a button; click or Enter pauses and plays it, with a gold focus ring', async ({ page }) => {
  await page.goto('/');
  const { ticker, pauseButton, playButton, playState } = tickerParts(page);

  // One button over the whole strip (a big tap target), next to the list rather than around it.
  await expect(pauseButton).toBeVisible();
  const [strip, button] = await Promise.all([ticker.boundingBox(), pauseButton.boundingBox()]);
  expect(button!.width).toBeCloseTo(strip!.width, 0);
  expect(button!.height).toBeGreaterThanOrEqual(44);
  await expect(pauseButton.getByRole('list')).toHaveCount(0);

  // Click: paused, and it stays paused after the mouse leaves.
  await pauseButton.click();
  await expect(playButton).toBeVisible();
  await page.mouse.move(5, 5);
  await expect.poll(playState).toBe('paused');

  // Keyboard: Tab from the hero's last button reaches it, with the gold ring; Enter plays it again.
  await page.getByRole('link', { name: en.hero.investorCta }).focus();
  await page.keyboard.press('Tab');
  await expect(playButton).toBeFocused();
  const ring = await playButton.evaluate((el) => {
    const s = getComputedStyle(el);
    return `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`;
  });
  expect(ring).toBe('solid 2px rgb(227, 181, 79)'); // --gold
  await page.keyboard.press('Enter');
  await expect(pauseButton).toBeFocused();
  await expect.poll(playState).toBe('running');
  await page.keyboard.press('Enter');
  await expect.poll(playState).toBe('paused');
});

test.describe('ticker on a touch phone', () => {
  test.use({ hasTouch: true, isMobile: true });

  test('M6c. a tap pauses it and the next tap plays it again (no sticky hover)', async ({ page }) => {
    await page.goto('/');
    const { pauseButton, playButton, playState } = tickerParts(page);
    await expect.poll(playState).toBe('running');
    await pauseButton.tap();
    await expect(playButton).toBeVisible();
    await expect.poll(playState).toBe('paused');
    await playButton.tap();
    await expect(pauseButton).toBeVisible();
    await expect.poll(playState).toBe('running');
  });
});

test.describe('ticker without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('M6d. no pause button, so the strip does not move: one static line', async ({ page }) => {
    await page.goto('/');
    const ticker = page.locator('[data-ticker]');
    await expect(ticker.locator('[data-ticker-toggle]')).toBeHidden();
    await expect(ticker.locator('.ticker__list[aria-hidden="true"]')).toBeHidden();
    expect(await ticker.locator('.ticker__track').evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  });
});

test('M7. each scroll reveal plays once, never again on the way back up', async ({ page }) => {
  await page.goto('/');
  const player = page.locator('.walkthrough__player');
  const title = page.locator('#walkthrough-title');
  await player.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(player).toHaveClass(/is-in/);
  await expect(title).toHaveClass(/is-in/);
  await expect.poll(() => player.evaluate((el) => el.getAnimations().length)).toBe(0); // reveal finished

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(300);
  await expect(player).toHaveClass(/is-in/);
  await player.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  // Already shown: nothing is moving in again.
  expect(await player.evaluate((el) => el.getAnimations().length)).toBe(0);
  expect(await player.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
});

test('M8. titles are split into whole words (never letters) and still read as one heading', async ({ page }) => {
  await page.goto('/');
  for (const [title, level] of [
    [en.hero.title, 1],
    [en.walkthrough.title, 2],
    [en.form.title, 2],
  ] as const) {
    const heading = page.getByRole('heading', { name: title, level, exact: true });
    await expect(heading).toHaveCount(1);
    const words = await heading.locator('.word__inner').allTextContents();
    expect(words).toEqual(title.split(/\s+/));
    expect(await heading.textContent()).toBe(title);
  }
});

test('M9. form: role pill slides, fields fade in, radio dot pops, fields shake once, sending shows dots', async ({ page, mock }) => {
  await open(page, '/');
  const f = form(page);
  const roleSwitch = page.locator('.role-switch');
  const pill = () => roleSwitch.evaluate((el) => getComputedStyle(el, '::before').transform);

  // The pill: under Founder at first, then slides under Investor.
  expect(await pill()).toBe('none');
  await f.roleButton('investor').click();
  await expect.poll(pill).not.toBe('none');
  const investorBlock = page.locator('[data-field="investor_type"]');
  expect(await investorBlock.evaluate((el) => getComputedStyle(el).animationName)).toBe('fade-up');
  await f.roleButton('founder').click();
  await expect.poll(pill).toBe('none');

  // Empty submit: each invalid field shakes once, and the class goes once its shake ends.
  const stageField = page.locator('[data-field="stage"]');
  await page.evaluate(() => {
    const shook: string[] = [];
    (window as unknown as { shook: string[] }).shook = shook;
    document.addEventListener('animationstart', (e) => {
      if (e.animationName === 'shake') shook.push((e.target as HTMLElement).dataset.field ?? '');
    });
  });
  await f.submit.click();
  await expect(f.error('full_name')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { shook: string[] }).shook.toSorted()))
    .toEqual(['business_name', 'email', 'full_name', 'sector', 'stage']);
  await expect(page.locator('.is-shaking')).toHaveCount(0);
  // A role field (stage) does not replay its fade-in once its shake has ended.
  expect(await stageField.evaluate((el) => el.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);

  // The chosen radio card's dot pops in.
  const stageCard = stageField.locator('.choice__card').first();
  await f.radio(en.form.stages.idea).check();
  expect(await stageCard.evaluate((el) => getComputedStyle(el, '::after').animationName)).toBe('dot-pop');

  // Sending: three dots, while screen readers still get "Sending…".
  await fillFounder(page);
  await passTimeCheck(page);
  await f.submit.click();
  await expect(f.submit.locator('.dots')).toBeVisible();
  await expect(f.submit).toHaveAccessibleName(en.form.sending);
  await expectSuccess(page);
  expect(mock.rows()).toHaveLength(1);
});

test('M10. success: circle, check, title words, then the rest; all fully shown at the end', async ({ page }) => {
  await open(page, '/');
  await fillFounder(page);
  await passTimeCheck(page);
  await form(page).submit.click();
  await expectSuccess(page);

  const success = page.locator('[data-success]');
  const animationOf = (selector: string) =>
    success.locator(selector).first().evaluate((el) => getComputedStyle(el).animationName);
  expect(await animationOf('.success__icon circle')).toBe('pop-in');
  expect(await animationOf('.success__icon path')).toBe('draw');
  expect(await animationOf('.word__inner')).toBe('word-rise');
  expect(await animationOf('.success__share')).toBe('fade-up');

  await expect.poll(() => notFullyShown(page, '[data-success]'), { timeout: 4000 }).toEqual([]);
  await expect(success.getByRole('heading', { name: en.success.title })).toBeFocused();
});
