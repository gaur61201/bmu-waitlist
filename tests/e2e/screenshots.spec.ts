// Screenshots for review (saved to screenshots/, git-ignored). Not visual-diff tests.
import type { Page } from '@playwright/test';
import { en, expect, expectSuccess, fillFounder, form, open, passTimeCheck, test } from './fixtures.ts';

const DIR = 'screenshots';
const shot = (page: Page, name: string, fullPage = false) =>
  page.screenshot({ path: `${DIR}/${name}.png`, fullPage, animations: 'disabled' });
const shotJoin = (page: Page, name: string) =>
  page.locator('#join').screenshot({ path: `${DIR}/${name}.png`, animations: 'disabled' });

for (const { width, height } of [
  { width: 390, height: 844 },
  { width: 360, height: 740 },
]) {
  const size = `${width}x${height}`;

  test.describe(`screenshots ${size}`, () => {
    test.use({ viewport: { width, height } });

    test('home, forms, errors, success', async ({ page }) => {
      await open(page, '/');
      await shot(page, `${size}-1-home-top`);

      await page.locator('#join').scrollIntoViewIfNeeded();
      await shotJoin(page, `${size}-2-founder-form`);

      await form(page).roleButton('investor').click();
      await shotJoin(page, `${size}-3-investor-form`);

      await form(page).roleButton('founder').click();
      await form(page).submit.click();
      await page.locator('body').click({ position: { x: 1, y: 1 } }); // drop focus ring from the field
      await shotJoin(page, `${size}-4-form-errors`);

      await fillFounder(page);
      await passTimeCheck(page);
      await form(page).submit.click();
      await expectSuccess(page);
      await shotJoin(page, `${size}-5-success`);
    });

    test('privacy and 404', async ({ page }) => {
      await page.goto('/privacy/');
      await shot(page, `${size}-6-privacy`, true);
      await page.goto('/this-page-does-not-exist');
      await shot(page, `${size}-7-404`);
    });
  });
}

test.describe('screenshot desktop', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('home at 1280 × 800', async ({ page }) => {
    await page.goto('/');
    await shot(page, '1280x800-home');
  });
});

// The walkthrough video playing on its own (muted, "Tap for sound" showing), then paused.
for (const { width, height } of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  const size = `${width}x${height}`;

  test.describe(`walkthrough ${size}`, () => {
    test.use({ viewport: { width, height }, reducedMotion: 'no-preference' }); // autoplay needs motion

    test('playing (muted) and paused', async ({ page }) => {
      await page.goto('/');
      const section = page.locator('.walkthrough');
      const video = section.locator('video');
      await section
        .locator('.walkthrough__player')
        .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));

      // A few seconds in, so the shot shows a scene rather than the opening frame.
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 15_000 }).toBeGreaterThan(4);
      expect(await video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(true);
      await expect(section.locator('[data-video-sound]')).toHaveText(en.walkthrough.tapForSound);
      await section.screenshot({ path: `${DIR}/${size}-walkthrough-playing.png`, animations: 'disabled' });

      await section.locator('[data-video-play]').click();
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
      await page.mouse.move(0, 0); // no hover colour on the play button
      await section.screenshot({ path: `${DIR}/${size}-walkthrough-paused.png`, animations: 'disabled' });

      // The ending ("Send them this.") with the replay and Share buttons.
      await video.evaluate((v: HTMLVideoElement) => {
        v.currentTime = Math.max(0, v.duration - 0.6);
        return v.play();
      });
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.ended), { timeout: 10_000 }).toBe(true);
      await expect(section.locator('[data-video-share]')).toBeVisible();
      await section.screenshot({ path: `${DIR}/${size}-walkthrough-ended.png`, animations: 'disabled' });
    });
  });
}
