// Unified diff parser (git diff / GitHub .diff output). Line-oriented and forgiving.
import { posix } from './util.js';

/**
 * @typedef {object} DiffLine
 * @property {'+'|'-'|' '} type
 * @property {string} text
 * @property {number|null} oldLine
 * @property {number|null} newLine
 */

/**
 * @typedef {object} Hunk
 * @property {string} id         file#n, stable within one diff
 * @property {string} file       new path (old path for deletions)
 * @property {number} oldStart
 * @property {number} newStart
 * @property {string} context    function/section context after the @@ header
 * @property {DiffLine[]} lines
 */

/**
 * @typedef {object} FileDiff
 * @property {string} path
 * @property {string|null} oldPath
 * @property {'added'|'deleted'|'modified'|'renamed'} status
 * @property {boolean} binary
 * @property {Hunk[]} hunks
 * @property {number} added
 * @property {number} removed
 */

/** @param {string} p */
function cleanPath(p) {
  let s = p.trim();
  if (s.startsWith('"') && s.endsWith('"')) s = s.slice(1, -1);
  s = s.replace(/\t.*$/, '');
  if (s === '/dev/null') return null;
  return posix(s.replace(/^[ab]\//, ''));
}

/**
 * Parse a unified diff into files and hunks.
 * @param {string} text
 * @returns {FileDiff[]}
 */
export function parseDiff(text) {
  /** @type {FileDiff[]} */ const files = [];
  /** @type {FileDiff|null} */ let cur = null;
  /** @type {Hunk|null} */ let hunk = null;
  let oldNo = 0;
  let newNo = 0;
  let oldLeft = 0;
  let newLeft = 0;
  /** @param {string} path @returns {FileDiff} */
  const start = (path) => {
    const f = /** @type {FileDiff} */ ({ path, oldPath: null, status: 'modified', binary: false, hunks: [], added: 0, removed: 0 });
    files.push(f);
    hunk = null;
    return f;
  };
  for (const line of String(text).replace(/\r\n?/g, '\n').split('\n')) {
    const inHunk = hunk !== null && (oldLeft > 0 || newLeft > 0);
    if (inHunk) {
      const hk = /** @type {Hunk} */ (/** @type {unknown} */ (hunk));
      const c = /** @type {FileDiff} */ (/** @type {unknown} */ (cur));
      const t = line[0];
      if (t === '+') {
        hk.lines.push({ type: '+', text: line.slice(1), oldLine: null, newLine: newNo++ });
        c.added++;
        newLeft--;
      } else if (t === '-') {
        hk.lines.push({ type: '-', text: line.slice(1), oldLine: oldNo++, newLine: null });
        c.removed++;
        oldLeft--;
      } else if (t === ' ' || line === '') {
        hk.lines.push({ type: ' ', text: line.slice(1), oldLine: oldNo++, newLine: newNo++ });
        oldLeft--;
        newLeft--;
      }
      // "\ No newline at end of file" and anything else: ignored.
      continue;
    }
    const g = /^diff --git "?a\/(.+?)"? "?b\/(.+?)"?$/.exec(line);
    if (g) {
      cur = start(posix(g[2]));
      cur.oldPath = posix(g[1]);
      continue;
    }
    if (line.startsWith('--- ')) {
      const p = cleanPath(line.slice(4));
      if (!cur || cur.hunks.length) cur = start(p ?? '');
      cur.oldPath = p;
      if (p === null) cur.status = 'added';
      continue;
    }
    if (line.startsWith('+++ ') && cur) {
      const p = cleanPath(line.slice(4));
      if (p === null) {
        cur.status = 'deleted';
        cur.path = cur.oldPath ?? cur.path;
      } else cur.path = p;
      if (cur.status === 'modified' && cur.oldPath && cur.oldPath !== cur.path) cur.status = 'renamed';
      continue;
    }
    if (!cur) continue;
    if (/^new file mode/.test(line)) cur.status = 'added';
    else if (/^deleted file mode/.test(line)) cur.status = 'deleted';
    else if (/^rename to /.test(line)) {
      cur.path = posix(line.slice(10));
      cur.status = 'renamed';
    } else if (/^Binary files /.test(line) || /^GIT binary patch/.test(line)) cur.binary = true;
    const h = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/.exec(line);
    if (h) {
      oldNo = Number(h[1]);
      newNo = Number(h[3]);
      oldLeft = h[2] === undefined ? 1 : Number(h[2]);
      newLeft = h[4] === undefined ? 1 : Number(h[4]);
      hunk = { id: '', file: cur.path, oldStart: oldNo, newStart: newNo, context: h[5].trim(), lines: [] };
      cur.hunks.push(hunk);
    }
  }
  for (const f of files) {
    f.hunks.forEach((h, i) => {
      h.file = f.path;
      h.id = `${f.path}#${i + 1}`;
    });
  }
  return files.filter((f) => f.path);
}

/** First changed line of a hunk on the new side (or old side for pure deletions). @param {Hunk} h */
export function hunkLine(h) {
  const add = h.lines.find((l) => l.type === '+');
  if (add) return /** @type {number} */ (add.newLine);
  const del = h.lines.find((l) => l.type === '-');
  return del ? /** @type {number} */ (del.oldLine) : h.newStart;
}

/** Changed lines (added and removed) of a hunk. @param {Hunk} h */
export const changed = (h) => h.lines.filter((l) => l.type !== ' ');

/**
 * True when every changed line is whitespace, a comment, an import or a bracket.
 * @param {Hunk} h
 */
export function trivialHunk(h) {
  return changed(h).every((l) => {
    const t = l.text.trim();
    return !t || /^(\/\/|#|\*|\/\*|\*\/|<!--|--)/.test(t) || /^(import\b|from\s+\S+\s+import\b|export \* from|require\()/.test(t) || /^[{}()[\];,]+$/.test(t);
  });
}
