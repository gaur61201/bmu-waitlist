// Short screen recordings of the motion for review, saved to screenshots/ (git-ignored).
// Only when asked: RECORD_DEMO=1 npx playwright test demo
// Load, slow scroll to the bottom, switch role, an empty submit (shake), fill in, submit to the mock.
import type { Page } from '@playwright/test';
import { en, expect, expectSuccess, form, test, uniqueEmail } from './fixtures.ts';

test.skip(!process.env.RECORD_DEMO, 'set RECORD_DEMO=1 to record the demo videos');

/** Scrolls by `distance` px in small wheel steps, so the recording looks like a person scrolling. */
async function slowScroll(page: Page, distance: number, stepPx = 24, pauseMs = 28) {
  const steps = Math.ceil(Math.abs(distance) / stepPx);
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, Math.sign(distance) * stepPx);
    await page.waitForTimeout(pauseMs);
  }
}

for (const { width, height, name, hover } of [
  { width: 390, height: 844, name: 'demo-390x844', hover: false },
  { width: 1280, height: 800, name: 'demo-1280x800', hover: true },
]) {
  test(`record ${name}`, async ({ browser, mock }) => {
    test.setTimeout(180_000);
    void mock; // starts the mock endpoint the form posts to
    const context = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      viewport: { width, height },
      reducedMotion: 'no-preference',
      recordVideo: { dir: 'test-results/demo-video', size: { width, height } },
    });
    const page = await context.newPage();
    const f = form(page);

    await page.goto('/');
    await page.mouse.move(width / 2, height - 40);
    await page.waitForTimeout(3200); // hero sequence, wordmark glint, button shine

    if (hover) {
      await page.getByRole('link', { name: en.hero.founderCta }).hover(); // shine again on hover
      await page.waitForTimeout(1400);
    }

    // Down to the cards (and on desktop, let the faint spotlight follow the pointer).
    await slowScroll(page, Math.round(height * 0.55));
    await page.waitForTimeout(900);
    if (hover) {
      const box = await page.locator('.points__list').boundingBox();
      if (box) {
        for (let x = box.x + 40; x < box.x + box.width - 40; x += 18) {
          await page.mouse.move(x, box.y + box.height / 2);
          await page.waitForTimeout(16);
        }
      }
      await page.mouse.move(width - 20, height / 2);
    }

    // On to the video: let it play a few seconds, muted.
    const toVideo = await page.locator('.walkthrough__player').evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.top + r.height / 2 - window.innerHeight / 2;
    });
    await slowScroll(page, toVideo);
    await page.waitForTimeout(3500);

    // Slowly to the bottom of the page.
    const left = await page.evaluate(() => document.documentElement.scrollHeight - window.scrollY - window.innerHeight);
    await slowScroll(page, left);
    await page.waitForTimeout(800);

    // Back up a little to the form: switch role (pill slides, fields fade), and back.
    const toForm = await page.locator('.role-switch').evaluate((el) => el.getBoundingClientRect().top - 140);
    await slowScroll(page, toForm);
    await page.waitForTimeout(500);
    await f.roleButton('investor').click();
    await page.waitForTimeout(1300);
    await f.roleButton('founder').click();
    await page.waitForTimeout(1100);

    // An empty submit: each missing field gives one small shake.
    await f.submit.click();
    await page.waitForTimeout(1300);

    // Fill in and send to the local mock: three dots, then the success sequence.
    await f.fullName.pressSequentially('Demo Founder', { delay: 45 });
    await f.businessName.pressSequentially('Demo Company', { delay: 45 });
    await f.email.pressSequentially(uniqueEmail('demo'), { delay: 20 });
    await f.radio(en.form.stages.registered).check();
    await page.waitForTimeout(500);
    await f.sector.selectOption('tech_apps');
    await page.waitForTimeout(400);
    await f.submit.click();
    await expectSuccess(page);
    await page.waitForTimeout(3000);

    await context.close();
    const video = page.video();
    expect(video).not.toBeNull();
    await video!.saveAs(`screenshots/${name}.webm`);
  });
}
