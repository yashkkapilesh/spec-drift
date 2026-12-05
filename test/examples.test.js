import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildExamples } from '../scripts/build-examples.js';
import { VERSION } from '../src/version.js';
import { ROOT, read } from './helpers.js';

test('committed example outputs are current (run npm run examples)', async () => {
  for (const f of await buildExamples()) assert.equal(read(f.path), f.content, f.path);
});

test('VERSION matches package.json', () => {
  assert.equal(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version, VERSION);
});

test('no model identifier appears outside the provider defaults', () => {
  for (const f of ['README.md', 'skill/spec-drift/SKILL.md', 'action.yml']) assert.ok(!/claude-[a-z]+-\d/.test(read(f)), f);
});
