import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validRange, readRange } from '../src/git.js';

test('only plain revision ranges are accepted', () => {
  for (const r of ['main..HEAD', 'origin/main...HEAD', 'abc123~2..abc123', 'v1.0.0..v1.1.0']) assert.ok(validRange(r), r);
  for (const r of ['--output=/etc/x', 'main..--exec', 'a b', 'main;rm', '$(id)']) assert.ok(!validRange(r), r);
  assert.throws(() => readRange('--help'));
});

test('readRange returns the diff and commit messages of a local repo', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sd-git-'));
  const git = (/** @type {string[]} */ ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd: dir, stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src/a.ts'), 'export const A = 1;\n');
  git('add', '-A');
  git('commit', '-qm', 'base');
  git('checkout', '-qb', 'feature');
  writeFileSync(join(dir, 'src/a.ts'), 'export const A = 2;\n');
  git('commit', '-qam', 'feat: a\n\nSpec: specs/a.md');
  const { diff, commits } = readRange('main..feature', dir);
  assert.match(diff, /\+export const A = 2;/);
  assert.match(commits, /Spec: specs\/a.md/);
});
