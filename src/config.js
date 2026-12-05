// Optional .spec-drift.json config. Every key is optional; unknown keys are ignored.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * @typedef {object} Config
 * @property {string} [spec]          default spec path when none is found in the PR
 * @property {number} [threshold]     mapping score (0..1) that counts as "covered"
 * @property {string[]} [ignore]      globs of changed files to leave out (generated code, fixtures)
 * @property {boolean} [expectAll]    count untouched requirements against fidelity
 * @property {number} [failUnder]     default --fail-under
 */

/**
 * Convert a glob (*, **, ?, {a,b}) into an anchored RegExp over POSIX paths.
 * @param {string} glob
 */
export function globToRegExp(glob) {
  let re = '';
  const g = String(glob).replace(/\\/g, '/').replace(/^\.\//, '');
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') {
        const slash = g[i + 2] === '/';
        re += slash ? '(?:.*/)?' : '.*';
        i += slash ? 2 : 1;
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else if (c === '{') re += '(?:';
    else if (c === '}') re += ')';
    else if (c === ',' && re.includes('(?:')) re += '|';
    else re += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

/**
 * Load config from a file (explicit) or ./.spec-drift.json (if present).
 * @param {string} [file]
 * @param {string} [cwd]
 * @returns {Config}
 */
export function loadConfig(file, cwd = process.cwd()) {
  const path = file ? resolve(cwd, file) : resolve(cwd, '.spec-drift.json');
  if (!existsSync(path)) {
    if (file) throw new Error(`Config file not found: ${file}`);
    return {};
  }
  const raw = readFileSync(path, 'utf8');
  if (raw.length > 64 * 1024) throw new Error('Config file is larger than 64 KB');
  /** @type {any} */ let j;
  try {
    j = JSON.parse(raw);
  } catch (e) {
    throw new Error(`Config file is not valid JSON: ${/** @type {Error} */ (e).message}`);
  }
  /** @type {Config} */ const c = {};
  if (typeof j.spec === 'string') c.spec = j.spec;
  if (typeof j.threshold === 'number' && j.threshold > 0 && j.threshold <= 1) c.threshold = j.threshold;
  if (Array.isArray(j.ignore)) c.ignore = j.ignore.filter((/** @type {unknown} */ x) => typeof x === 'string').slice(0, 200);
  if (typeof j.expectAll === 'boolean') c.expectAll = j.expectAll;
  if (typeof j.failUnder === 'number') c.failUnder = j.failUnder;
  return c;
}
