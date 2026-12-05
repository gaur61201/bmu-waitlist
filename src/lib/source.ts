// Where the visitor came from: ?src= in the URL, kept for the whole visit.
import { SRC_PATTERN } from './validate.ts';

const STORAGE_KEY = 'waitlist_src';
export const DEFAULT_SOURCE = 'direct';

/** Lowercased and trimmed; null unless it is 1–30 chars of a–z, 0–9, - and _. */
export function cleanSource(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim().toLowerCase();
  return SRC_PATTERN.test(value) ? value : null;
}

/**
 * A valid ?src= wins and is saved for the visit; otherwise the saved one; otherwise "direct".
 * Storage can be missing or throw (private modes, blocked storage), so every access is guarded.
 */
export function resolveSource(search: string, storage: Pick<Storage, 'getItem' | 'setItem'> | null): string {
  const fromUrl = cleanSource(new URLSearchParams(search).get('src'));
  try {
    if (fromUrl) {
      storage?.setItem(STORAGE_KEY, fromUrl);
      return fromUrl;
    }
    const saved = cleanSource(storage?.getItem(STORAGE_KEY));
    if (saved) return saved;
  } catch {
    // Storage blocked: fall through.
  }
  return fromUrl ?? DEFAULT_SOURCE;
}
