// Read a commit range from a local git repository. The only module that runs a process:
// `git` is called with an argument array (never a shell), and the range is validated first.
import { execFileSync } from 'node:child_process';
import { MAX_DIFF_BYTES } from './util.js';

/**
 * Accept only plain revision ranges: refs, SHAs, ~, ^, .., ... (no options, no spaces).
 * @param {string} range
 */
export function validRange(range) {
  return /^[\w./~^@{}-]+(\.\.\.?[\w./~^@{}-]+)?$/.test(range) && !range.startsWith('-') && !range.includes('..-');
}

/**
 * @param {string[]} args
 * @param {string} cwd
 */
function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: MAX_DIFF_BYTES, stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 });
}

/**
 * Diff and commit messages for a range like `main..HEAD` or `origin/main...HEAD`.
 * @param {string} range
 * @param {string} [cwd]
 * @returns {{diff: string, commits: string}}
 */
export function readRange(range, cwd = process.cwd()) {
  if (!validRange(range)) throw new Error(`Not a valid git range: ${range}`);
  const diff = git(['diff', '--no-color', '--no-ext-diff', '-M', range, '--'], cwd);
  const logRange = range.includes('...') ? range.replace('...', '..') : range.includes('..') ? range : `${range}..HEAD`;
  const commits = git(['log', '--no-color', '--format=%B%n----', logRange, '--'], cwd);
  return { diff, commits };
}
