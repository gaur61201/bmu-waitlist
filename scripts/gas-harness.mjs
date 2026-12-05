// Runs apps-script/Code.gs in Node with the Google services stubbed out.
// Used by the unit tests (in-memory sheet) and by the local mock endpoint (CSV sheet).
// No real Google calls are ever made.

import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

export const CODE_PATH = fileURLToPath(new URL('../apps-script/Code.gs', import.meta.url));

// ---------- Sheet storage backends ----------

/** In-memory "Signups" tab. Pass rows: null for "tab does not exist yet". */
export function memoryStore(rows = null) {
  let data = rows;
  return {
    exists: () => data !== null,
    create: () => {
      data = [];
    },
    read: () => (data ?? []).map((r) => [...r]),
    append: (row) => {
      data.push([...row]);
    },
    get rows() {
      return data;
    },
  };
}

/** "Signups" tab stored as a CSV file (the mock). Re-read on every call, so tests can clear it. */
export function csvStore(path) {
  return {
    exists: () => existsSync(path),
    create: () => writeFileSync(path, ''),
    read: () => (existsSync(path) ? parseCsv(readFileSync(path, 'utf8')) : []),
    append: (row) => appendFileSync(path, toCsvLine(row) + '\n'),
  };
}

export function toCsvLine(row) {
  return row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(',');
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

// ---------- Google service stubs ----------

/** Like Sheets: a leading apostrophe only forces text; getValues() doesn't return it. */
const shown = (v) => (typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v);

function spreadsheetStub(store, calls) {
  const sheet = {
    getLastRow: () => store.read().length,
    appendRow(row) {
      store.append(row.map((v) => (v === null || v === undefined ? '' : String(v))));
      return sheet;
    },
    getRange(row, col, numRows = 1, numCols = 1) {
      return {
        getValues: () =>
          store
            .read()
            .slice(row - 1, row - 1 + numRows)
            .map((r) => Array.from({ length: numCols }, (_, c) => shown(r[col - 1 + c] ?? ''))),
      };
    },
    setFrozenRows(n) {
      calls.frozenRows = n;
    },
  };
  return {
    getActiveSpreadsheet: () => ({
      getSheetByName: (name) => (name === 'Signups' && store.exists() ? sheet : null),
      insertSheet: (name) => {
        calls.insertedSheet = name;
        store.create();
        return sheet;
      },
    }),
    flush() {},
  };
}

function cacheStub(map) {
  return {
    get: (key) => (map.has(key) ? map.get(key) : null),
    put: (key, value) => {
      map.set(key, String(value));
    },
  };
}

/** Utilities.formatDate, for the one pattern Code.gs uses. */
function formatDate(date, timeZone, pattern) {
  if (pattern !== "yyyy-MM-dd'T'HH:mm:ssXXX") throw new Error(`formatDate stub: unsupported pattern ${pattern}`);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
      timeZoneName: 'longOffset',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  const offset = parts.timeZoneName === 'GMT' ? '+00:00' : parts.timeZoneName.replace('GMT', '');
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${offset}`;
}

/**
 * Loads Code.gs into a fresh vm context.
 * @param {object} [options]
 * @param {ReturnType<typeof memoryStore>} [options.store] where rows go (default: in-memory, no tab yet)
 * @param {boolean} [options.mailFails] make MailApp.sendEmail throw
 * @param {boolean} [options.lockFails] make waitLock throw (lock timeout)
 * @param {number} [options.fixedNow] pin Date.now() inside Code.gs (keeps the throttle window fixed)
 * @param {Console} [options.console] console for Code.gs logs (default: silent)
 */
export function loadAppsScript(options = {}) {
  const store = options.store ?? memoryStore();
  const mail = [];
  const cache = new Map();
  const calls = { lockWaits: 0, lockReleases: 0 };
  const silent = { log() {}, info() {}, warn() {}, error() {} };

  const context = vm.createContext({
    console: options.console ?? silent,
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput(content) {
        return {
          content,
          mimeType: 'text/plain',
          setMimeType(type) {
            this.mimeType = type;
            return this;
          },
          getContent() {
            return this.content;
          },
        };
      },
    },
    SpreadsheetApp: spreadsheetStub(store, calls),
    LockService: {
      getScriptLock: () => ({
        waitLock() {
          calls.lockWaits++;
          if (options.lockFails) throw new Error('Lock timeout');
        },
        releaseLock() {
          calls.lockReleases++;
        },
      }),
    },
    CacheService: { getScriptCache: () => cacheStub(cache) },
    MailApp: {
      sendEmail(to, subject, body) {
        if (options.mailFails) throw new Error('Service invoked too many times for one day: email.');
        mail.push({ to, subject, body });
      },
    },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'owner@example.com' }) },
    Utilities: { formatDate },
  });

  vm.runInContext(readFileSync(CODE_PATH, 'utf8'), context, { filename: 'Code.gs' });
  if (options.fixedNow !== undefined) vm.runInContext(`Date.now = () => ${Number(options.fixedNow)};`, context);

  /** Values from the vm come from another realm; JSON round-trip makes them plain. */
  const plain = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

  return {
    store,
    mail,
    cache,
    calls,
    /** Evaluate an expression inside Code.gs, e.g. run('SITE_NAME'). */
    run: (expression) => plain(vm.runInContext(expression, context)),
    validate: (payload) => plain(context.validate(payload)),
    doGet: () => {
      const out = context.doGet({ parameter: {} });
      return { mimeType: out.mimeType, body: JSON.parse(out.getContent()) };
    },
    /** POSTs a body (object → JSON string; string sent as-is) the way the site does. */
    doPost: (body) => {
      const contents = typeof body === 'string' ? body : JSON.stringify(body);
      const out = context.doPost({
        postData: { contents, type: 'text/plain', length: contents.length, name: 'postData' },
        parameter: {},
        contentLength: contents.length,
      });
      return { mimeType: out.mimeType, body: JSON.parse(out.getContent()) };
    },
  };
}
