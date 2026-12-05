import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chunksOf, scoreChunk, idfOf, measure, TEST_FILE, NOISE_FILE } from '../src/map.js';
import { parseDiff } from '../src/diff.js';
import { parseSpec } from '../src/spec.js';
import { read, addFile } from './helpers.js';

test('a new file is split into one chunk per declaration', () => {
  const chunks = chunksOf(parseDiff(read('examples/team-invites/pr.diff'))).filter((c) => c.file === 'src/invites/service.ts');
  const labels = chunks.map((c) => c.label);
  for (const fn of ['sendInvite', 'resendInvite', 'revokeInvite', 'markBounced', 'listPendingInvites', 'acceptInvite']) assert.ok(labels.includes(fn), fn);
});

test('test files are split per test case and carry test names', () => {
  const chunks = chunksOf(parseDiff(read('examples/team-invites/pr.diff'))).filter((c) => c.test);
  assert.ok(chunks.some((c) => c.testNames.includes('revokes a pending invite')));
});

test('a replaced constant stays one chunk and remembers its old value', () => {
  const chunks = chunksOf(parseDiff(read('examples/team-invites/pr.diff'))).filter((c) => c.file === 'src/invites/config.ts');
  const ttl = chunks.flatMap((c) => c.constants).find((k) => k.constant.name === 'INVITE_TTL_DAYS');
  assert.equal(ttl?.constant.value, 7);
  assert.equal(ttl?.old?.value, 14);
});

test('test and noise file patterns', () => {
  for (const f of ['test/a.test.ts', 'src/x.spec.js', 'tests/test_api.py', 'pkg/api_test.go']) assert.ok(TEST_FILE.test(f), f);
  assert.ok(!TEST_FILE.test('src/testimonials.ts'));
  for (const f of ['package-lock.json', 'docs/x.md', 'dist/app.js', 'go.sum']) assert.ok(NOISE_FILE.test(f), f);
  assert.ok(!NOISE_FILE.test('src/app.ts'));
});

test('explicit IDs, routes and quoted UI text are strong signals', () => {
  const { requirements } = parseSpec('## Requirements\n- **EXP-4**: Admins can export with `GET /api/export/{id}` and see "Export ready".\n- **EXP-5**: Exports are kept for 7 days.\n');
  const idf = idfOf(requirements);
  const [byRoute] = chunksOf(parseDiff(addFile('src/routes.ts', ['router.get("/api/export/:id", handler);', 'res.send(1);'])));
  const s = scoreChunk(byRoute, requirements[0], idf);
  assert.ok(s.signals.some((x) => x.kind === 'route'));
  assert.ok(s.score >= 0.8);
  const [byId] = chunksOf(parseDiff(addFile('src/a.ts', ['// EXP-4: export handler', 'export function handle() {}'])));
  assert.ok(scoreChunk(byId, requirements[0], idf).signals.some((x) => x.kind === 'id'));
  const [byText] = chunksOf(parseDiff(addFile('src/b.ts', ['toast("Export ready");', 'done();'])));
  assert.ok(scoreChunk(byText, requirements[0], idf).signals.some((x) => x.kind === 'identifier'));
  assert.ok(scoreChunk(byText, requirements[1], idf).score < 0.5);
});

test('measure links constants to the right requirement number', () => {
  const { requirements } = parseSpec(read('examples/team-invites/docs/specs/team-invites.md'));
  const chunks = chunksOf(parseDiff(read('examples/team-invites/pr.diff')));
  const m = measure(chunks, requirements, idfOf(requirements));
  assert.deepEqual([...m.keys()].sort(), ['INV-11', 'INV-15', 'INV-2', 'INV-3', 'INV-8']);
  assert.equal(m.get('INV-3')?.[0].pass, false);
  assert.equal(m.get('INV-8')?.[0].pass, true, '20 is inside "at most 25"');
});

test('a unit-only constant name (DAY_MS) is never matched', () => {
  const { requirements } = parseSpec('## Requirements\n- Links must expire after 14 days.\n');
  const chunks = chunksOf(parseDiff(addFile('src/t.ts', ['const DAY_MS = 24 * 60 * 60 * 1000;', 'use(DAY_MS);'])));
  assert.equal(measure(chunks, requirements, idfOf(requirements)).size, 0);
});
