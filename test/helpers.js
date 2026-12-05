// Shared test helpers.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspect } from '../src/inspect.js';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const read = (/** @type {string} */ p) => readFileSync(join(ROOT, p), 'utf8');

/** The bundled team-invites example, inspected. */
export function teamInvites(extra = {}) {
  return inspect({
    spec: read('examples/team-invites/docs/specs/team-invites.md'),
    specPath: 'docs/specs/team-invites.md',
    diff: read('examples/team-invites/pr.diff'),
    prBody: read('examples/team-invites/pr.md'),
    change: 'PR #142',
    ...extra,
  });
}

/** Build a tiny unified diff adding `lines` to `file`. */
export function addFile(file, lines) {
  return [`diff --git a/${file} b/${file}`, 'new file mode 100644', '--- /dev/null', `+++ b/${file}`, `@@ -0,0 +1,${lines.length} @@`, ...lines.map((l) => `+${l}`), ''].join('\n');
}
