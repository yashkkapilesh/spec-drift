import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quantities, evalNumeric, constantOn, constantBase, inTolerance, inUnitOf } from '../src/numbers.js';

test('quantities: units, operators and counted nouns', () => {
  const q = (/** @type {string} */ s) => quantities(s).map((x) => [x.value, x.unit, x.dim, x.op]);
  assert.deepEqual(q('An admin can send at most 50 invites per day.'), [[50, 'invites', 'count', 'max']]);
  assert.deepEqual(q('Invite links must expire after 14 days.'), [[14, 'days', 'time', 'eq']]);
  assert.deepEqual(q('Respond within 300 ms at p95.'), [[300, 'ms', 'time', 'max']]);
  assert.deepEqual(q('Passwords of at least 12 characters.'), [[12, 'characters', 'count', 'min']]);
  assert.deepEqual(q('Uploads up to 5 MB.'), [[5, 'MB', 'size', 'max']]);
});

test('quantities skip IDs, versions, percentiles and bare numbers', () => {
  assert.deepEqual(quantities('INV-12 in version 1.2.3 at p99 for release 2'), []);
});

test('quantities convert to base units', () => {
  assert.equal(quantities('expire after 2 hours')[0].base, 7200);
  assert.equal(quantities('at most 5 MB')[0].base, 5 * 1024 * 1024);
});

test('evalNumeric evaluates arithmetic and refuses anything else', () => {
  assert.equal(evalNumeric('14 * 24 * 60 * 60 * 1000'), 1209600000);
  assert.equal(evalNumeric('5_000'), 5000);
  assert.equal(evalNumeric('(2 + 3) * 4'), 20);
  assert.equal(evalNumeric('process.exit(1)'), null);
  assert.equal(evalNumeric('1 +'), null);
});

test('constantOn reads assignments in several languages', () => {
  assert.deepEqual(pick(constantOn('export const INVITE_TTL_DAYS = 7; // short')), ['INVITE_TTL_DAYS', 7, 'days']);
  assert.deepEqual(pick(constantOn('  ttlMs: 14 * 24 * 60 * 60 * 1000,')), ['ttlMs', 1209600000, 'ms']);
  assert.deepEqual(pick(constantOn('TTL = timedelta(days=14)')), ['TTL', 14, 'days']);
  assert.deepEqual(pick(constantOn('MAX_COUPONS_PER_ORDER = 1')), ['MAX_COUPONS_PER_ORDER', 1, null]);
  assert.equal(constantOn('return 5;'), null);
  assert.equal(constantOn('const x = foo(3);'), null);
});

test('rates and MIN_ prefixes are not units', () => {
  assert.equal(constantOn('const MAX_INVITES_PER_DAY = 50;')?.unit, null);
  assert.equal(constantOn('MIN_PASSWORD_LENGTH = 12')?.unit, null);
  assert.equal(constantBase(/** @type {any} */ (constantOn('TIMEOUT_SECONDS = 2'))).base, 2);
});

test('tolerance bands follow at most / at least / exactly', () => {
  const [max] = quantities('at most 25 invites');
  const [min] = quantities('at least 12 characters');
  const [eq] = quantities('after 14 days');
  assert.equal(inTolerance(max, 20), true);
  assert.equal(inTolerance(max, 26), false);
  assert.equal(inTolerance(min, 11), false);
  assert.equal(inTolerance(eq, 14 * 86400), true);
  assert.equal(inTolerance(eq, 7 * 86400), false);
  assert.equal(inUnitOf(7 * 86400, eq), '7 days');
});

/** @param {any} c */
function pick(c) {
  return c ? [c.name, c.value, c.unit] : null;
}
