import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from '../src/inspect.js';
import { teamInvites, read, addFile } from './helpers.js';

test('team-invites example: covered, contradicted, untouched and unspecified', () => {
  const r = teamInvites();
  const st = Object.fromEntries(r.characteristics.map((c) => [c.req.id, c.status]));
  assert.equal(st['INV-3'], 'contradicted');
  for (const id of ['INV-1', 'INV-2', 'INV-4', 'INV-5', 'INV-6', 'INV-7', 'INV-8', 'INV-9', 'INV-11', 'INV-15']) assert.equal(st[id], 'covered', id);
  for (const id of ['INV-10', 'INV-12', 'INV-13', 'INV-14', 'AC-1']) assert.equal(st[id], 'untouched', id);
  assert.deepEqual(r.unspecified.map((u) => u.file), ['src/invites/domain-allowlist.ts', 'src/analytics/track.ts']);
});

test('fidelity = in tolerance / (in tolerance + out of tolerance + unspecified files)', () => {
  const s = teamInvites().summary;
  assert.equal(s.fidelity, Math.round((100 * s.covered) / (s.covered + s.contradicted + s.unspecified)));
  assert.equal(s.fidelity, 77);
  assert.equal(s.ignoredFiles, 1, 'package-lock.json is ignored');
});

test('--expect-all counts untouched requirements', () => {
  const s = teamInvites({ expectAll: true }).summary;
  assert.equal(s.fidelity, Math.round((100 * 10) / (10 + 1 + 2 + 5)));
});

test('a stricter threshold covers fewer requirements', () => {
  assert.ok(teamInvites({ threshold: 0.9 }).summary.covered < teamInvites().summary.covered);
});

test('the out-of-tolerance measurement records the previous value', () => {
  const c = teamInvites().characteristics.find((x) => x.req.id === 'INV-3');
  const m = c?.measurements[0];
  assert.equal(m?.constant, 'INVITE_TTL_DAYS');
  assert.equal(m?.previous?.base, 14 * 86400);
});

test('claimed IDs that no code maps to are reported', () => {
  const r = teamInvites({ prBody: 'Implements INV-1 to INV-3 and INV-14.' });
  assert.deepEqual(r.claimedMissing, ['INV-14']);
});

test('edits to the spec itself are noted, not counted as unspecified', () => {
  const diff = read('examples/team-invites/pr.diff') + addFile('docs/specs/team-invites.md', ['- **INV-16**: New rule must apply.']);
  const r = teamInvites({ diff });
  assert.equal(r.specChanged?.file, 'docs/specs/team-invites.md');
  assert.ok(!r.unspecified.some((u) => u.file.endsWith('.md')));
});

test('ignore patterns leave files out', () => {
  const r = teamInvites({ ignore: [/^src\/analytics\//] });
  assert.deepEqual(r.unspecified.map((u) => u.file), ['src/invites/domain-allowlist.ts']);
});

test('empty inputs give a well-formed report', () => {
  const r = inspect({ spec: '# Nothing here', specPath: 'x.md', diff: '' });
  assert.equal(r.summary.requirements, 0);
  assert.equal(r.summary.fidelity, null);
});

test('deterministic: the same input gives the same result', () => {
  assert.deepEqual(JSON.stringify(teamInvites()), JSON.stringify(teamInvites()));
});
