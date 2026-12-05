import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main, parseArgs, prText } from '../src/cli.js';
import { ROOT } from './helpers.js';

/** @param {string[]} argv @param {Record<string,string|undefined>} [env] */
async function run(argv, env = {}) {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (s) => (out += s), err: (s) => (err += s), env: { SPEC_DRIFT_DATE: '2026-12-05', ...env }, cwd: ROOT, isTTY: false });
  return { code, out, err };
}

test('demo runs keyless and finds the spec from the PR description', async () => {
  const r = await run(['demo']);
  assert.equal(r.code, 0);
  assert.match(r.out, /INV-3 is out of tolerance/);
  assert.match(r.out, /link in PR description/);
});

test('gates exit 1 and say why', async () => {
  const a = await run(['demo', '--fail-under', '90']);
  assert.equal(a.code, 1);
  assert.match(a.err, /spec fidelity 77% is below 90%/);
  const b = await run(['check', '--root', 'examples/team-invites', '--diff', 'examples/team-invites/pr.diff', '--pr', 'examples/team-invites/pr.md', '--max-contradictions', '0']);
  assert.equal(b.code, 1);
  const c = await run(['check', '--root', 'examples/checkout-coupons', '--diff', 'examples/checkout-coupons/changes.diff', '--commits', 'examples/checkout-coupons/commits.txt', '--fail-under', '100', '--max-unspecified', '0']);
  assert.equal(c.code, 0, c.err);
});

test('usage errors exit 2 with a helpful message', async () => {
  assert.equal((await run(['check', '--spec', 'nope.md'])).code, 2);
  const r = await run(['check', '--diff', 'examples/team-invites/pr.diff']);
  assert.equal(r.code, 2);
  assert.match(r.err, /No spec found/);
  assert.equal((await run(['check', '--diff'])).code, 2);
  assert.equal((await run(['frobnicate'])).code, 2);
});

test('--out writes every artifact; --format json is valid JSON', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'spec-drift-'));
  const r = await run(['demo', '--out', dir, '--format', 'json']);
  assert.equal(r.code, 0);
  assert.deepEqual(readdirSync(dir).sort(), ['card.svg', 'report.html', 'report.json', 'report.md', 'report.sarif']);
  assert.equal(JSON.parse(r.out).summary.fidelity, 77);
});

test('reqs lists extracted requirements with their numbers', async () => {
  const r = await run(['reqs', 'examples/team-invites/docs/specs/team-invites.md']);
  assert.equal(r.code, 0);
  assert.match(r.out, /16 requirements/);
  assert.match(r.out, /INV-2 .*\[<=50 invites\]/);
});

test('--llm --dry-run prints payloads and sends nothing', async () => {
  const r = await run(['demo', '--llm', '--dry-run']);
  assert.equal(r.code, 0);
  assert.match(r.err, /Requirement INV-3: Invite links must expire after 14 days/);
  assert.match(r.err, /Provider: none configured/);
});

test('--comment without a token is skipped politely', async () => {
  const r = await run(['demo', '--comment']);
  assert.equal(r.code, 0);
  assert.match(r.err, /needs GITHUB_TOKEN/);
});

test('reads the PR from a GitHub Actions event payload', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'spec-drift-ev-'));
  const ev = join(dir, 'event.json');
  writeFileSync(ev, JSON.stringify({ pull_request: { number: 7, title: 'Invites', body: readFileSync(join(ROOT, 'examples/team-invites/pr.md'), 'utf8') } }));
  const r = await run(['check', '--root', 'examples/team-invites', '--diff', 'examples/team-invites/pr.diff', '--format', 'md'], { GITHUB_EVENT_PATH: ev, GITHUB_REPOSITORY: 'o/r' });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /for PR #7 against `docs\/specs\/team-invites.md`/);
});

test('argument parsing and PR text helpers', () => {
  assert.deepEqual(parseArgs(['check', '--diff=-', '-o', 'x', '--badge']).flags, { diff: '-', output: 'x', badge: true });
  assert.deepEqual(prText('{"pull_request":{"title":"T","body":"B","number":3}}'), { title: 'T', body: 'B', number: 3 });
  assert.equal(prText('## My PR\n\nbody').title, 'My PR');
});
