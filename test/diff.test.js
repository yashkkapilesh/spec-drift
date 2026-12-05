import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDiff, hunkLine, trivialHunk } from '../src/diff.js';
import { read, addFile } from './helpers.js';

test('parses files, statuses and line counts of a git diff', () => {
  const files = parseDiff(read('examples/team-invites/pr.diff'));
  const byPath = Object.fromEntries(files.map((f) => [f.path, f]));
  assert.equal(files.length, 9);
  assert.equal(byPath['src/invites/domain-allowlist.ts'].status, 'added');
  assert.equal(byPath['src/invites/config.ts'].status, 'modified');
  assert.equal(byPath['src/invites/config.ts'].removed, 1);
  assert.equal(byPath['src/invites/config.ts'].added, 4);
});

test('tracks old and new line numbers inside hunks', () => {
  const [f] = parseDiff(['--- a/x.js', '+++ b/x.js', '@@ -10,3 +10,3 @@ function go()', ' keep', '-old', '+new', ' tail', ''].join('\n'));
  const h = f.hunks[0];
  assert.equal(h.context, 'function go()');
  assert.deepEqual(h.lines.map((l) => [l.type, l.oldLine, l.newLine]), [[' ', 10, 10], ['-', 11, null], ['+', null, 11], [' ', 12, 12]]);
  assert.equal(hunkLine(h), 11);
});

test('a removed line that starts with "-- " is not mistaken for a file header', () => {
  const [f] = parseDiff(['diff --git a/q.sql b/q.sql', '--- a/q.sql', '+++ b/q.sql', '@@ -1,2 +1,1 @@', '--- a comment', ' select 1;', ''].join('\n'));
  assert.equal(f.path, 'q.sql');
  assert.equal(f.removed, 1);
  assert.equal(f.hunks[0].lines[0].text, '-- a comment');
});

test('handles deletions, renames and binary files', () => {
  const text = ['diff --git a/old.js b/old.js', 'deleted file mode 100644', '--- a/old.js', '+++ /dev/null', '@@ -1 +0,0 @@', '-gone', 'diff --git a/a.js b/b.js', 'similarity index 100%', 'rename from a.js', 'rename to b.js', 'diff --git a/i.png b/i.png', 'Binary files a/i.png and b/i.png differ', ''].join('\n');
  const files = parseDiff(text);
  assert.deepEqual(files.map((f) => [f.path, f.status, f.binary]), [['old.js', 'deleted', false], ['b.js', 'renamed', false], ['i.png', 'modified', true]]);
});

test('import-only and comment-only hunks are trivial', () => {
  const [f] = parseDiff(addFile('a.ts', ['import { x } from "./x";', '// note']));
  assert.equal(trivialHunk(f.hunks[0]), true);
  const [g] = parseDiff(addFile('b.ts', ['export const LIMIT = 5;']));
  assert.equal(trivialHunk(g.hunks[0]), false);
});
