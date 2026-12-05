// Site-wide settings. The name, site URL and contact email live ONLY here.
// Kept as plain constants (no Vite-only APIs) so Node scripts can import this file too.

export const SITE_NAME = 'BMU';
export const SITE_URL = 'https://bmu.gaureshnaik.cloud';
export const CONTACT_EMAIL = 'naikg8033@gmail.com';

/**
 * Google Apps Script web app URL (public by design, safe to commit).
 * For local work, PUBLIC_SHEET_ENDPOINT in a git-ignored .env overrides it.
 */
export const SHEET_ENDPOINT =
  'https://script.google.com/macros/s/AKfycbwBv0d8qQS-d5r-yHg07QNRVwQh037LdG8vb15m6c56EQ4IR42X5F395cI2-oKB6rgt/exec';

/** While false, every page carries <meta name="robots" content="noindex, nofollow">. */
export const ALLOW_INDEXING = false;

/** Submissions faster than this (ms since page load) are treated as bots. */
export const MIN_FILL_MS = 3000;

export const LANG = 'en';
export const DIR: 'ltr' | 'rtl' = 'ltr';
