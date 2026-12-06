# Waitlist site

A one-page waitlist for founders and investors. Static site built with [Astro](https://astro.build),
plain CSS and one small TypeScript file for the form. Signups go to a private Google Sheet through a
Google Apps Script web app.

Needs Node 22.23.4 or newer.

## Where things live

| What | Where |
|---|---|
| Name, site URL, contact email, endpoint, flags | `src/config.ts` (only here) |
| All visible English text | `src/content/en.ts` |
| Design tokens and styles | `src/styles/global.css` |
| Walkthrough video and its poster | `public/video/`, shown by `src/components/Walkthrough.astro`, buttons and autoplay in `src/scripts/walkthrough.ts` |
| Form logic | `src/scripts/signup.ts`, rules in `src/lib/validate.ts` |
| Signup endpoint (paste into Google) | `apps-script/Code.gs`, steps in `apps-script/README.md` |
| Local stand-in for that endpoint | `scripts/mock-endpoint.mjs` |

## Run it locally

```sh
npm install
cp .env.example .env      # points the form at the local mock
npm run mock              # terminal 1: mock endpoint on http://localhost:8787, rows in mock-signups.csv
npm run dev               # terminal 2: site on http://localhost:4321
```

The mock runs the real `apps-script/Code.gs` with Google's services stubbed, and it answers like
Google does (redirect to a one-time URL, CORS header, no preflight).

## Tests and checks

```sh
npm run test:unit         # Code.gs and validate.ts against one shared set of cases, plus the mock
npx playwright install chromium webkit   # once (WebKit runs the video tests as an iPhone)
npm run test:e2e          # builds the site against a test mock (port 8788), serves it on 4322
npm test                  # both
npm run check:contrast    # colour pairs from global.css
npm run check:budget      # each page's HTML + CSS + JS under 50 KB (run after test:e2e or a real build)
npm run check:live        # the live site: up, right Apps Script URL in its JS, Apps Script answers (GET only)
```

After every deploy, GitHub Actions runs `check:live` too (job `check` in `.github/workflows/deploy.yml`).
It never submits a signup or writes to the sheet. If it fails, the run fails and GitHub emails.

End-to-end screenshots are written to `screenshots/` (git-ignored). Astro allows one preview server
per project, so stop any running `npm run preview` (`npx astro preview stop`) before `npm run test:e2e`.

## Share image and icons

`npm run make:og` rebuilds `public/og.png`, `public/apple-touch-icon.png` and `public/favicon.svg` from
the name in `src/config.ts` and the strings file. Commit the results.

## Before a real build

`npm run build` stops with an error unless the form would post to a deployed Apps Script web app
(`https://script.google.com/.../exec`). So:

1. Put the Apps Script URL in `SHEET_ENDPOINT` in `src/config.ts`.
2. Remove `PUBLIC_SHEET_ENDPOINT` from `.env`: `astro build` reads `.env` too, and it points at the mock.

The end-to-end tests build against the mock by setting `WAITLIST_ALLOW_TEST_ENDPOINT=1` themselves
(in `playwright.config.ts`). Never set it yourself, and never deploy a build that printed
"Test build".

### Content-Security-Policy

GitHub Pages can't send custom headers, so Astro writes the policy into each page as a `<meta>` tag
at build time (not in `npm run dev`). Scripts, styles, fonts and images only come from the site
itself; Astro adds hashes for the few inline scripts it makes. The form may only connect to the
endpoint's origin and `https://script.googleusercontent.com` (where Google redirects the reply).
Because of this, never add an inline `<style>`, `<script>` or `style="..."` attribute by hand:
the browser will block it. Put styles in `src/styles/global.css` and code in `src/scripts/`.

While `ALLOW_INDEXING` is `false`, every page has `noindex, nofollow`. `robots.txt` still allows
crawling so search engines can see that tag.
