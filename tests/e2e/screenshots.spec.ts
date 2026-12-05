// Screenshots for review (saved to screenshots/, git-ignored). Not visual-diff tests.
import type { Page } from '@playwright/test';
import { expectSuccess, fillFounder, form, open, passTimeCheck, test } from './fixtures.ts';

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
