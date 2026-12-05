// Picks the strings file for the site language. Arabic later: add ar.ts and switch on LANG.
import { en } from './en.ts';

export const t = en;

/** Splits a string around the "{email}" marker so the email can be rendered as a link. */
export function aroundEmail(text: string): [string, string] {
  const [before = '', after = ''] = text.split('{email}');
  return [before, after];
}
