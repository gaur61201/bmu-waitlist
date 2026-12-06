import { defineConfig, devices } from '@playwright/test';
import { MOCK_PORT, SITE_PORT } from './tests/e2e/ports.ts';

// Tests build the site pointed at a test-only mock (port 8788) and serve it on 4322,
// so they never clash with `npm run mock` (8787) or `npm run dev` (4321).

export default defineConfig({
  testDir: 'tests/e2e',
  // One worker: the tests share one mock and one CSV file.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${SITE_PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      // Reduced motion by default, for stable tests. Specs about motion or autoplay turn it on
      // with test.use({ reducedMotion: 'no-preference' }).
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' },
    },
    {
      // Safari's engine with an iPhone profile (touch, mobile), for the video tests: autoplay rules
      // differ most on iPhones.
      name: 'webkit-iphone',
      testMatch: /walkthrough\.spec\.ts/,
      use: { ...devices['iPhone 13'], reducedMotion: 'reduce' },
    },
  ],
  webServer: {
    command: `npm run build && npx astro preview --port ${SITE_PORT} --host 127.0.0.1`,
    url: `http://127.0.0.1:${SITE_PORT}`,
    // The flag lets this build post to the mock; a plain `npm run build` refuses to.
    env: { PUBLIC_SHEET_ENDPOINT: `http://127.0.0.1:${MOCK_PORT}`, WAITLIST_ALLOW_TEST_ENDPOINT: '1' },
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
