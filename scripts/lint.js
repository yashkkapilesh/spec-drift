#!/usr/bin/env node
// Zero-dependency lint: syntax check + a few safety/style rules for every JS file.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const DIRS = ['bin', 'src', 'test', 'scripts'];
/** @type {[RegExp, string][]} */
const BANNED = [
  [/\beval\s*\(/, 'eval() is not allowed'],
  [/new\s+Function\s*\(/, 'new Function() is not allowed'],
  [/from 'node:child_process'/, 'child_process is only allowed in src/git.js'],
  [/\bconsole\.log\(/, 'use the io helpers instead of console.log in src/'],
];

/** @param {string} dir @returns {string[]} */
function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === 'fixtures' ? [] : walk(p);
    return p.endsWith('.js') ? [p] : [];
  });
}

let problems = 0;
for (const file of DIRS.flatMap((d) => walk(join(ROOT, d)))) {
  const rel = relative(ROOT, file);
  const src = readFileSync(file, 'utf8');
  const check = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (check.status !== 0) {
    problems++;
    process.stderr.write(`${rel}: syntax error\n${check.stderr}\n`);
  }
  if (rel.startsWith('src')) {
    for (const [re, msg] of BANNED) {
      if (rel.replace(/\\/g, '/') === 'src/git.js' && msg.includes('child_process')) continue;
      if (re.test(src)) {
        problems++;
        process.stderr.write(`${rel}: ${msg}\n`);
      }
    }
  }
  src.split('\n').forEach((line, i) => {
    if (/\t/.test(line)) {
      problems++;
      process.stderr.write(`${rel}:${i + 1}: tab character\n`);
    }
    if (/\s+$/.test(line)) {
      problems++;
      process.stderr.write(`${rel}:${i + 1}: trailing whitespace\n`);
    }
  });
  if (!src.endsWith('\n')) {
    problems++;
    process.stderr.write(`${rel}: missing final newline\n`);
  }
}
if (problems) {
  process.stderr.write(`lint: ${problems} problem(s)\n`);
  process.exit(1);
}
process.stdout.write('lint: ok\n');
