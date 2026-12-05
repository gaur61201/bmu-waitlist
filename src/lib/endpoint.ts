// Build-time checks for the signup endpoint (used by astro.config.mjs and the unit tests).
// Never shipped to the browser.

/** The test scripts set this to 1 so a build may post to the local mock. Nobody else sets it. */
export const ALLOW_TEST_ENDPOINT_FLAG = 'WAITLIST_ALLOW_TEST_ENDPOINT';

/** Apps Script answers with a redirect to a one-time URL on this origin. */
export const GOOGLE_REPLY_ORIGIN = 'https://script.googleusercontent.com';

function parse(endpoint: string): URL | null {
  try {
    return new URL(endpoint);
  } catch {
    return null;
  }
}

/** A deployed Apps Script web app: https://script.google.com/.../exec (not the owner-only /dev URL). */
export function isAppsScriptUrl(endpoint: string): boolean {
  const url = parse(endpoint);
  return (
    url !== null &&
    url.protocol === 'https:' &&
    url.hostname === 'script.google.com' &&
    url.port === '' &&
    url.username === '' &&
    url.password === '' &&
    url.pathname.endsWith('/exec')
  );
}

/** Why a build must stop, or null when the endpoint is fine for this build. */
export function endpointProblem(endpoint: string, allowTestEndpoint: boolean): string | null {
  if (!endpoint) {
    return 'No signup endpoint. Put the Apps Script web app URL in SHEET_ENDPOINT in src/config.ts.';
  }
  if (isAppsScriptUrl(endpoint)) return null;
  const url = parse(endpoint);
  if (allowTestEndpoint && url !== null && (url.protocol === 'http:' || url.protocol === 'https:')) return null;
  return (
    `Signup endpoint "${endpoint}" is not an Apps Script web app URL (https://script.google.com/.../exec). ` +
    'Set SHEET_ENDPOINT in src/config.ts, and remove PUBLIC_SHEET_ENDPOINT from .env (it points at the mock).'
  );
}

/** connect-src for the Content-Security-Policy: the endpoint's origin plus Google's redirect origin. */
export function connectSources(endpoint: string): string[] {
  const url = parse(endpoint);
  const origins = url !== null && (url.protocol === 'http:' || url.protocol === 'https:') ? [url.origin] : [];
  if (!origins.includes(GOOGLE_REPLY_ORIGIN)) origins.push(GOOGLE_REPLY_ORIGIN);
  return origins;
}
