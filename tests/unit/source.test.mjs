// ?src= handling: cleaning, defaults, and keeping it for the visit.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { cleanSource, resolveSource } from '../../src/lib/source.ts';

const memoryStorage = () => {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) };
};

describe('cleanSource', () => {
  test('keeps lowercase a-z, 0-9, - and _', () => assert.equal(cleanSource('wa-group_2'), 'wa-group_2'));
  test('lowercases first', () => assert.equal(cleanSource('LinkedIn'), 'linkedin'));
  test('trims', () => assert.equal(cleanSource('  share '), 'share'));
  test('rejects other characters', () => assert.equal(cleanSource('a b'), null));
  test('rejects script-like input', () => assert.equal(cleanSource('<script>'), null));
  test('rejects over 30 chars', () => assert.equal(cleanSource('a'.repeat(31)), null));
  test('accepts exactly 30 chars', () => assert.equal(cleanSource('a'.repeat(30)), 'a'.repeat(30)));
  test('rejects empty', () => assert.equal(cleanSource(''), null));
  test('rejects null', () => assert.equal(cleanSource(null), null));
});

describe('resolveSource', () => {
  test('no src: direct', () => assert.equal(resolveSource('', memoryStorage()), 'direct'));
  test('valid src is used and saved', () => {
    const storage = memoryStorage();
    assert.equal(resolveSource('?src=linkedin', storage), 'linkedin');
    assert.equal(resolveSource('', storage), 'linkedin', 'kept for the visit');
  });
  test('a new valid src replaces the saved one', () => {
    const storage = memoryStorage();
    resolveSource('?src=linkedin', storage);
    assert.equal(resolveSource('?src=share', storage), 'share');
  });
  test('invalid src falls back to the saved one', () => {
    const storage = memoryStorage();
    resolveSource('?src=share', storage);
    assert.equal(resolveSource('?src=%3Cbad%3E', storage), 'share');
  });
  test('invalid src with nothing saved: direct', () => assert.equal(resolveSource('?src=!!', memoryStorage()), 'direct'));
  test('no storage: still works', () => assert.equal(resolveSource('?src=share', null), 'share'));
  test('storage that throws: still works', () => {
    const throwing = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('blocked');
      },
    };
    assert.equal(resolveSource('?src=share', throwing), 'share');
    assert.equal(resolveSource('', throwing), 'direct');
  });
});
