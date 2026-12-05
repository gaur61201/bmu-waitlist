// @ts-check
import { defineConfig } from 'astro/config';
import { loadEnv } from 'vite';
import { SHEET_ENDPOINT, SITE_URL } from './src/config.ts';
import { ALLOW_TEST_ENDPOINT_FLAG, connectSources, endpointProblem, isAppsScriptUrl } from './src/lib/endpoint.ts';

// The endpoint a production build bakes into the page: the environment and .env first
// (exactly as Vite resolves import.meta.env), then SHEET_ENDPOINT in src/config.ts.
const endpoint = loadEnv('production', process.cwd(), 'PUBLIC_').PUBLIC_SHEET_ENDPOINT || SHEET_ENDPOINT;
const allowTestEndpoint = process.env[ALLOW_TEST_ENDPOINT_FLAG] === '1';

/**
 * A build stops unless the form would post to a deployed Apps Script web app.
 * The test scripts set WAITLIST_ALLOW_TEST_ENDPOINT=1 to build against the local mock.
 */
function endpointGuard() {
  return {
    name: 'endpoint-guard',
    hooks: {
      /** @param {{ command: string, logger: import('astro').AstroIntegrationLogger }} options */
      'astro:config:setup': ({ command, logger }) => {
        if (command !== 'build') return;
        const problem = endpointProblem(endpoint, allowTestEndpoint);
        if (problem) throw new Error(problem);
        if (!isAppsScriptUrl(endpoint)) {
          logger.warn(`Test build: signups go to ${endpoint}. Never deploy this build.`);
        }
      },
    },
  };
}

export default defineConfig({
  site: SITE_URL,
  output: 'static',
  build: { format: 'directory' },
  devToolbar: { enabled: false },
  // No Markdown here; turning the highlighter off also drops its CSP warning (it uses inline styles).
  markdown: { syntaxHighlight: false },
  integrations: [endpointGuard()],
  // Astro writes a CSP meta tag into every page at build (not in dev). Scripts and styles may
  // only come from this site; Astro adds hashes for the inline ones it makes itself.
  // So: no hand-written inline <style>, <script> or style="" attributes anywhere.
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        `connect-src ${connectSources(endpoint).join(' ')}`,
        "img-src 'self' data:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ],
    },
  },
});
