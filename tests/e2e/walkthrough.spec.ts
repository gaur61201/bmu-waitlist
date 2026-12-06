// The walkthrough video: placement, our buttons instead of the browser's controls, muted autoplay on
// screen, every case where it must not start on its own, and the Share button.
// Runs in Chromium and in WebKit (Safari's engine) with an iPhone profile; see playwright.config.ts.
// Playwright's WebKit on Windows does not apply the iPhone's autoplay rules, so test 15c imitates them.
import type { Page } from '@playwright/test';
import { SITE_URL } from '../../src/config.ts';
import { en, expect, test, watchCsp } from './fixtures.ts';

// Autoplay only happens with motion allowed (the config defaults to reduced motion);
// test 17 turns reduced motion back on to check that case.
test.use({ reducedMotion: 'no-preference' });

const VIDEO_PATH = '/video/BMU_WALKTHROUGH_web720_v2.mp4';
const POSTER_PATH = '/video/walkthrough-poster-v2.jpg';
// Earlier cuts: removed, and renamed away from so no browser shows a cached old ending.
const OLD_PATHS = ['/video/BMU_WALKTHROUGH_web720.mp4', '/video/walkthrough-poster.jpg', '/video/walkthrough.mp4'];
const SHARE_URL = new URL('/?src=share', SITE_URL).href;
const w = en.walkthrough;

const parts = (page: Page) => {
  const player = page.locator('.walkthrough__player');
  return {
    player,
    video: page.getByLabel(w.videoLabel),
    playButton: player.locator('[data-video-play]'),
    soundButton: player.locator('[data-video-sound]'),
    shareButton: player.locator('[data-video-share]'),
    shareStatus: player.locator('[data-video-share-status]'),
    progress: player.locator('.walkthrough__progress'),
    progressBar: player.locator('[data-video-progress]'),
  };
};

const videoState = (page: Page) =>
  parts(page).video.evaluate((v: HTMLVideoElement) => ({
    paused: v.paused,
    ended: v.ended,
    muted: v.muted,
    time: v.currentTime,
  }));

/** Video centred on screen (all of it visible at 390 × 844). */
const scrollToVideo = (page: Page) =>
  parts(page).player.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));

/**
 * Back to the top of the page: the video is fully off screen. Waits two frames so the page has seen
 * it leave (WebKit may otherwise skip straight to the next scroll, as if it never left).
 */
const scrollAway = (page: Page) =>
  page.evaluate(async () => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
  });

/** Only `share` of the video's height on screen, at the bottom of the viewport. */
const scrollToShowShare = (page: Page, share: number) =>
  parts(page).player.evaluate((el, s) => {
    const r = el.getBoundingClientRect();
    window.scrollBy({ top: r.top - (window.innerHeight - r.height * s), behavior: 'instant' });
  }, share);

const expectPlaying = (page: Page) =>
  expect
    .poll(
      async () => {
        const s = await videoState(page);
        return !s.paused && s.time > 0.2;
      },
      { timeout: 15_000 },
    )
    .toBe(true);

const expectPaused = (page: Page) => expect.poll(async () => (await videoState(page)).paused).toBe(true);

/** Gives the page time to (wrongly) start the video, then checks it did not. */
async function expectStaysPaused(page: Page) {
  await page.waitForTimeout(1000);
  expect((await videoState(page)).paused).toBe(true);
}

/**
 * Statuses of every response for the video file. Only Chromium reports media responses to
 * Playwright, so what downloads is checked there. Playwright's WebKit (Windows) also loads media
 * whatever preload says, so in WebKit the tests check our preload value only.
 */
function videoResponses(page: Page) {
  const statuses: number[] = [];
  page.on('response', (r) => {
    if (new URL(r.url()).pathname === VIDEO_PATH) statuses.push(r.status());
  });
  return statuses;
}

test('13b. Content-Security-Policy: poster and video load and play, no violations', async ({ page, browserName }) => {
  const { violations, cspConsoleErrors } = await watchCsp(page);
  const statuses = videoResponses(page);
  const poster = page.waitForResponse((r) => new URL(r.url()).pathname === POSTER_PATH);

  await page.goto('/');
  expect((await poster).status()).toBe(200);

  await scrollToVideo(page);
  await expectPlaying(page);
  if (browserName === 'chromium') {
    expect(statuses.length).toBeGreaterThan(0);
    expect(statuses.every((s) => s === 200 || s === 206)).toBe(true);
  }

  // The progress line moves (its width is set through the CSSOM, which the policy allows).
  await expect.poll(() => parts(page).progressBar.evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThan(0);

  expect(await violations()).toEqual([]);
  expect(cspConsoleErrors()).toEqual([]);
});

test('14. walkthrough: placement, no browser controls, only our three buttons, 9:16 at every width', async ({ page }) => {
  // Layout only: measured at rest, not mid-reveal (the frame scales in from 0.96 with motion on).
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const sections = await page.evaluate(() => [...document.querySelectorAll('main section')].map((s) => s.classList[0]));
  expect(sections).toEqual(['hero', 'points', 'walkthrough', 'join']);

  await expect(page.getByRole('heading', { level: 2, name: w.title })).toBeVisible();
  await expect(page.getByText(w.note, { exact: true })).toBeVisible();

  const { player, video, playButton, soundButton, shareButton, progress } = parts(page);
  expect(
    await video.evaluate((v: HTMLVideoElement) => ({
      tag: v.tagName,
      controls: v.controls,
      controlsList: v.getAttribute('controlslist'),
      muted: v.muted,
      mutedAttribute: v.defaultMuted,
      disablePictureInPicture: v.hasAttribute('disablepictureinpicture'),
      playsInline: v.playsInline,
      autoplayAttribute: v.autoplay,
      loop: v.loop,
      src: new URL(v.src).pathname,
      poster: new URL(v.poster).pathname,
    })),
  ).toEqual({
    tag: 'VIDEO',
    controls: false,
    controlsList: 'nodownload noplaybackrate noremoteplayback',
    muted: true,
    mutedAttribute: true,
    disablePictureInPicture: true,
    playsInline: true,
    autoplayAttribute: false,
    loop: false,
    src: VIDEO_PATH,
    poster: POSTER_PATH,
  });

  // Only three controls, all real buttons. Before it plays, only the play button shows.
  await expect(player.locator('button')).toHaveCount(3);
  await expect(player.locator('a, input, select, textarea, [tabindex]')).toHaveCount(0);
  await expect(playButton).toBeVisible();
  await expect(playButton).toHaveAttribute('aria-label', w.play);
  await expect(soundButton).toBeHidden();
  await expect(shareButton).toBeHidden();
  const playBox = (await playButton.boundingBox())!;
  expect(Math.min(playBox.width, playBox.height)).toBeGreaterThanOrEqual(44);

  // The progress line is only a picture: hidden from screen readers and not clickable.
  expect(
    await progress.evaluate((el) => ({ ariaHidden: el.getAttribute('aria-hidden'), pointer: getComputedStyle(el).pointerEvents })),
  ).toEqual({ ariaHidden: 'true', pointer: 'none' });

  // No right-click menu on the video (it would offer "Save video as…").
  expect(
    await video.evaluate((v) => v.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))),
  ).toBe(false);

  // The files are there, with the right types.
  for (const [path, type] of [
    [VIDEO_PATH, 'video/mp4'],
    [POSTER_PATH, 'image/jpeg'],
  ]) {
    const res = await page.request.get(path);
    expect(res.status(), path).toBe(200);
    expect(res.headers()['content-type'], path).toContain(type);
  }
  for (const path of OLD_PATHS) expect((await page.request.get(path)).status(), path).toBe(404);

  // Phone: the full column (390 minus 20px padding each side). Desktop: about 360px, centred.
  for (const [viewport, width] of [
    [{ width: 390, height: 844 }, 350],
    [{ width: 1280, height: 800 }, 360],
  ] as const) {
    await page.setViewportSize(viewport);
    const b = (await player.boundingBox())!;
    expect(b.width, `width at ${viewport.width}`).toBeCloseTo(width, 0);
    expect(b.height / b.width, `9:16 at ${viewport.width}`).toBeCloseTo(16 / 9, 2);
    expect(b.x + b.width / 2, `centred at ${viewport.width}`).toBeCloseTo(viewport.width / 2, 0);
  }
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test("14b. the browser's own controls show, our buttons stay hidden", async ({ page }) => {
    await page.goto('/');
    await expect(parts(page).video).toHaveAttribute('controls', '');
    await expect(page.locator('[data-video-controls]')).toBeHidden();
  });
});

test('15. on screen: plays muted with "Tap for sound"; pauses off screen, plays again when back', async ({ page }) => {
  await page.goto('/');
  const { player, playButton, soundButton } = parts(page);

  // Under half of it on screen: not yet.
  await scrollToShowShare(page, 0.3);
  await expectStaysPaused(page);

  // All of it on screen: plays, muted.
  await scrollToVideo(page);
  await expectPlaying(page);
  expect((await videoState(page)).muted).toBe(true);
  await expect(soundButton).toBeVisible();
  await expect(soundButton).toHaveText(w.tapForSound);
  await expect(soundButton).toHaveAttribute('aria-label', w.tapForSound);
  await expect(playButton).toHaveAttribute('aria-label', w.pause);
  await expect(player.getByRole('button')).toHaveCount(3); // play/pause, sound, share
  await expect(parts(page).shareButton).toBeVisible();
  const soundBox = (await soundButton.boundingBox())!;
  expect(Math.min(soundBox.width, soundBox.height)).toBeGreaterThanOrEqual(44);

  // Off screen: pauses.
  await scrollAway(page);
  await expectPaused(page);

  // Back on screen: plays again (the visitor didn't pause it).
  await scrollToVideo(page);
  await expectPlaying(page);
});

test('15b. one tap on "Tap for sound" keeps the sound on for the rest of the visit', async ({ page }) => {
  await page.goto('/');
  const { soundButton } = parts(page);
  await scrollToVideo(page);
  await expectPlaying(page);

  await soundButton.click();
  expect((await videoState(page)).muted).toBe(false);
  await expect(soundButton).toHaveAttribute('aria-label', w.mute);
  await expect(soundButton.locator('.video-sound__text')).toBeHidden();

  await scrollAway(page);
  await expectPaused(page);
  await scrollToVideo(page);
  await expectPlaying(page);
  expect((await videoState(page)).muted).toBe(false);

  // And it can be muted again.
  await soundButton.click();
  expect((await videoState(page)).muted).toBe(true);
  await expect(soundButton).toHaveAttribute('aria-label', w.tapForSound);
});

test('15c. iPhone rules: muted and playsinline are in the HTML from the start, and it still autoplays', async ({ page }) => {
  // The page as served, before any script runs.
  const html = await (await page.request.get('/')).text();
  const tag = html.match(/<video\b[^>]*>/)?.[0] ?? '';
  expect(tag).toMatch(/\smuted[\s>]/);
  expect(tag).toMatch(/\splaysinline[\s>]/);

  // Like iOS Safari: play() without a tap is refused unless the video is muted, and was muted and
  // set to play in the page by the HTML itself (not added later by a script).
  await page.addInitScript(() => {
    const fromHtml = new WeakSet<HTMLMediaElement>();
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof HTMLVideoElement && node.hasAttribute('muted') && node.hasAttribute('playsinline')) {
            fromHtml.add(node);
          }
        }
      }
    }).observe(document, { childList: true, subtree: true });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (!this.muted || !fromHtml.has(this)) return Promise.reject(new DOMException('Refused', 'NotAllowedError'));
      return play.call(this);
    };
  });
  await page.goto('/');

  await scrollToVideo(page);
  await expectPlaying(page);
  expect((await videoState(page)).muted).toBe(true);
  await expect(parts(page).playButton).toHaveAttribute('aria-label', w.pause);
});

test('16. paused by the visitor (button or a tap on the video): never starts again on its own', async ({ page }) => {
  for (const how of ['button', 'tap on the video'] as const) {
    await page.goto('/');
    const { video, playButton } = parts(page);
    await scrollToVideo(page);
    await expectPlaying(page);

    if (how === 'button') await playButton.click();
    else await video.click({ position: { x: 40, y: 60 } });
    await expectPaused(page);
    await expect(playButton, how).toHaveAttribute('aria-label', w.play);
    await expect(playButton, how).toHaveCSS('opacity', '1');

    await scrollAway(page);
    await scrollToVideo(page);
    await expectStaysPaused(page);

    // Pressing play starts it again.
    await playButton.click();
    await expectPlaying(page);
  }
});

test('17. reduced motion: no autoplay, nothing downloads, just the play button', async ({ page }) => {
  const statuses = videoResponses(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const { playButton, soundButton } = parts(page);

  await scrollToVideo(page);
  await expectStaysPaused(page);
  expect(statuses).toEqual([]);
  expect(await parts(page).video.evaluate((v: HTMLVideoElement) => v.preload)).toBe('none');
  await expect(playButton).toBeVisible();
  await expect(playButton).toHaveAttribute('aria-label', w.play);
  await expect(soundButton).toBeHidden();

  // A tap still plays it.
  await playButton.click();
  await expectPlaying(page);
});

test('17b. Save-Data: no autoplay, nothing downloads, just the play button', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));
  const statuses = videoResponses(page);
  await page.goto('/');

  await scrollToVideo(page);
  await expectStaysPaused(page);
  expect(statuses).toEqual([]);
  expect(await parts(page).video.evaluate((v: HTMLVideoElement) => v.preload)).toBe('none');
  await expect(parts(page).playButton).toBeVisible();
  await expect(parts(page).playButton).toHaveAttribute('aria-label', w.play);
});

test('18. play() refused (e.g. iPhone Low Power Mode): the play button shows, no errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('Refused', 'NotAllowedError'));
  });
  await page.goto('/');

  await scrollToVideo(page);
  await expectStaysPaused(page);
  await expect(parts(page).playButton).toBeVisible();
  await expect(parts(page).playButton).toHaveAttribute('aria-label', w.play);
  expect(errors).toEqual([]);
});

test('18b. refused once: the play button shows, and it tries again the next time it comes on screen', async ({ page }) => {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    let refusals = 1;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (refusals-- > 0) return Promise.reject(new DOMException('Refused', 'NotAllowedError'));
      return play.call(this);
    };
  });
  await page.goto('/');

  await scrollToVideo(page);
  await expectStaysPaused(page);
  await expect(parts(page).playButton).toHaveAttribute('aria-label', w.play);

  await scrollAway(page);
  await scrollToVideo(page);
  await expectPlaying(page);
  expect((await videoState(page)).muted).toBe(true);
});

test('19. at the end: replay button, no restart on its own; replay starts from the beginning', async ({ page }) => {
  await page.goto('/');
  const { video, playButton, progress, progressBar } = parts(page);
  await scrollToVideo(page);
  await expectPlaying(page);

  // Test only: jump to just before the end.
  await video.evaluate((v: HTMLVideoElement) => {
    v.currentTime = v.duration - 0.6;
  });
  await expect.poll(async () => (await videoState(page)).ended, { timeout: 10_000 }).toBe(true);
  await expect(playButton).toHaveAttribute('aria-label', w.replay);
  await expect(playButton).toHaveCSS('opacity', '1');
  // Replay sits low, below the ending's lines, and above the Share and sound pills.
  const [frame, replay, share] = [
    (await parts(page).player.boundingBox())!,
    (await playButton.boundingBox())!,
    (await parts(page).shareButton.boundingBox())!,
  ];
  expect(replay.y - frame.y).toBeGreaterThan(frame.height * 0.75);
  expect(replay.y + replay.height).toBeLessThan(share.y);
  expect(replay.x + replay.width / 2).toBeCloseTo(frame.x + frame.width / 2, 0);
  const full = (await progress.boundingBox())!.width;
  await expect.poll(async () => (await progressBar.boundingBox())!.width).toBeCloseTo(full, 0);

  await scrollAway(page);
  await scrollToVideo(page);
  await expectStaysPaused(page);
  expect((await videoState(page)).ended).toBe(true);

  await playButton.click();
  await expectPlaying(page);
  expect((await videoState(page)).time).toBeLessThan(5);
});

const preloadOf = (page: Page) => parts(page).video.evaluate((v: HTMLVideoElement) => v.preload);

test('20. buffering starts once the video is within about 800px of the screen, not before', async ({ page, browserName }) => {
  // The page ships with preload="none".
  const html = await (await page.request.get('/')).text();
  expect(html).toMatch(/<video[^>]*preload="none"/);

  // A short screen: the video starts more than 800px below it, so nothing loads.
  await page.setViewportSize({ width: 390, height: 400 });
  const statuses = videoResponses(page);
  await page.goto('/');
  const gap = await parts(page).player.evaluate((el) => el.getBoundingClientRect().top - window.innerHeight);
  expect(gap).toBeGreaterThan(800);
  await page.waitForTimeout(1000);
  expect(await preloadOf(page)).toBe('none');
  expect(statuses).toEqual([]);

  // Scroll until it is about 700px below the screen: buffering starts while it is still off screen.
  await page.evaluate((g) => window.scrollBy({ top: g - 700, behavior: 'instant' }), gap);
  await expect.poll(() => preloadOf(page)).toBe('auto');
  if (browserName === 'chromium') {
    await expect.poll(() => statuses.length).toBeGreaterThan(0);
    expect(statuses.every((s) => s === 200 || s === 206)).toBe(true);
  }
  expect((await videoState(page)).paused).toBe(true);
  // HAVE_FUTURE_DATA or better: enough is buffered to start playing smoothly.
  await expect.poll(() => parts(page).video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(3);
});

test('20b. on a phone the video is already near, but nothing downloads while the page is still loading', async ({ page, browserName }) => {
  const statuses = videoResponses(page);
  // Hold back the page's load event for a moment by slowing the fonts.
  await page.route('**/*.woff2', async (route) => {
    await new Promise((done) => setTimeout(done, 2000));
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => document.readyState), 'page still loading').not.toBe('complete');
  expect(await preloadOf(page)).toBe('none');
  expect(statuses).toEqual([]);

  await page.waitForLoadState('load');
  await expect.poll(() => preloadOf(page)).toBe('auto');
  if (browserName === 'chromium') await expect.poll(() => statuses.length).toBeGreaterThan(0);
});

// ---------- Share ("Send them this.") ----------

/** Records navigator.share calls; `outcome` says what the share sheet does. */
async function stubShareSheet(page: Page, outcome: 'shared' | 'closed' | 'missing') {
  await page.addInitScript((outcome) => {
    const calls: unknown[] = [];
    (window as unknown as { shareCalls: unknown[] }).shareCalls = calls;
    if (outcome === 'missing') {
      Object.defineProperty(Navigator.prototype, 'share', { value: undefined, configurable: true });
      return;
    }
    Object.defineProperty(Navigator.prototype, 'share', {
      configurable: true,
      value: (data: unknown) => {
        calls.push(data);
        return outcome === 'shared' ? Promise.resolve() : Promise.reject(new DOMException('closed', 'AbortError'));
      },
    });
  }, outcome);
}
const shareCalls = (page: Page) => page.evaluate(() => (window as unknown as { shareCalls: unknown[] }).shareCalls);
const clipboardText = (page: Page) => page.evaluate(() => navigator.clipboard.readText());
/** Clipboard access for the checks: Chromium only (Playwright can't grant or read it in WebKit). */
const clipboardPermissions = async ({ browserName }: { browserName: string }, use: (p: string[]) => Promise<void>) =>
  use(browserName === 'chromium' ? ['clipboard-read', 'clipboard-write'] : []);

/** Plays the video so its buttons show, then pauses it (a still frame for the checks). */
async function startThenPause(page: Page) {
  await scrollToVideo(page);
  await expectPlaying(page);
  await parts(page).playButton.click();
  await expectPaused(page);
}

test.describe('share on a computer', () => {
  // A mouse, no touch screen (in the WebKit project: Safari on a Mac).
  test.use({ hasTouch: false, isMobile: false, permissions: clipboardPermissions });

  test('21. beside the sound button once it plays; a click copies the ?src=share link and says "Link copied"', async ({ page, browserName }) => {
    await stubShareSheet(page, 'shared'); // available, but a computer copies instead
    await page.goto('/');
    const { shareButton, soundButton, shareStatus } = parts(page);
    await startThenPause(page);

    // Same style and line as the sound button, at the other corner, not overlapping.
    await expect(shareButton).toBeVisible();
    await expect(shareButton).toHaveText(w.share);
    const [share, sound] = [(await shareButton.boundingBox())!, (await soundButton.boundingBox())!];
    expect(share.y).toBeCloseTo(sound.y, 0);
    expect(share.height).toBeCloseTo(sound.height, 0);
    expect(share.height).toBeGreaterThanOrEqual(44);
    expect(share.x + share.width).toBeLessThan(sound.x);
    const look = (el: Element) => {
      const s = getComputedStyle(el);
      return [s.borderRadius, s.borderColor, s.backgroundColor, s.fontSize, s.fontWeight].join(' ');
    };
    expect(await shareButton.evaluate(look)).toBe(await soundButton.evaluate(look));

    await shareButton.click();
    await expect(shareButton).toHaveText(w.linkCopied);
    await expect(shareStatus).toHaveText(w.linkCopied);
    if (browserName === 'chromium') expect(await clipboardText(page)).toBe(SHARE_URL);
    expect(await shareCalls(page)).toEqual([]);
    expect((await videoState(page)).paused).toBe(true); // the click did not reach the video
    await expect(shareButton).toHaveText(w.share, { timeout: 5000 });
    await expect(shareStatus).toHaveText('');
  });
});

test.describe('share on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, permissions: clipboardPermissions });

  test('21b. opens the share sheet with the ?src=share link', async ({ page }) => {
    await stubShareSheet(page, 'shared');
    await page.goto('/');
    await startThenPause(page);
    await parts(page).shareButton.tap();
    await expect.poll(() => shareCalls(page)).toEqual([{ title: await page.title(), url: SHARE_URL }]);
    await expect(parts(page).shareButton).toHaveText(w.share); // nothing copied
  });

  test('21c. closing the share sheet does nothing; with no share sheet it copies instead', async ({ page, browserName }) => {
    await stubShareSheet(page, 'closed');
    await page.goto('/');
    await startThenPause(page);
    await parts(page).shareButton.tap();
    await expect.poll(async () => (await shareCalls(page)).length).toBe(1);
    await page.waitForTimeout(300);
    await expect(parts(page).shareButton).toHaveText(w.share);

    await stubShareSheet(page, 'missing');
    await page.reload();
    await startThenPause(page);
    await parts(page).shareButton.tap();
    await expect(parts(page).shareButton).toHaveText(w.linkCopied);
    if (browserName === 'chromium') expect(await clipboardText(page)).toBe(SHARE_URL);
  });
});
