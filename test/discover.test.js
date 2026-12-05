import { test } from 'node:test';
import assert from 'node:assert/strict';
import { specRefs, findSpec, claimedIds } from '../src/discover.js';

test('specRefs finds trailers, links, blob URLs and bare paths', () => {
  const refs = specRefs('Spec: docs/specs/a.md\nSee [the PRD](https://github.com/o/r/blob/main/docs/prd/b.md#goals) and specs/c.feature.');
  assert.deepEqual(refs.map((r) => r.ref), ['docs/specs/a.md', 'docs/prd/b.md', 'specs/c.feature']);
  assert.equal(refs[0].how, 'Spec: trailer');
});

test('findSpec prefers commit trailers, then links, and checks the file exists', () => {
  const exists = (/** @type {string} */ p) => ['specs/x.md', 'docs/specs/y.md'].includes(p);
  assert.deepEqual(findSpec({ prBody: 'Implements [spec](docs/specs/y.md)', commits: 'feat: x\n\nSpec: specs/x.md', exists }), { path: 'specs/x.md', how: 'Spec: trailer in a commit message' });
  assert.equal(findSpec({ prBody: 'see docs/specs/missing.md', exists })?.path, undefined);
  assert.equal(findSpec({ changedFiles: ['src/a.ts', 'docs/specs/y.md'], exists })?.how, 'the only spec file changed in the diff');
});

test('claimedIds expands ranges and ignores deferred work', () => {
  const ids = ['INV-1', 'INV-2', 'INV-3', 'INV-4', 'INV-9', 'INV-10'];
  const got = claimedIds('Implements INV-1 to INV-3 and INV-9.\nINV-10 comes in the next PR.', ids);
  assert.deepEqual([...got].sort(), ['INV-1', 'INV-2', 'INV-3', 'INV-9']);
});
