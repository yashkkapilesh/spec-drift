// Small shared helpers. No dependencies.
import { createHash } from 'node:crypto';

/** Largest spec / PR body we accept (bytes). Inputs are untrusted. */
export const MAX_SPEC_BYTES = 2 * 1024 * 1024;
/** Largest diff we accept (bytes). */
export const MAX_DIFF_BYTES = 8 * 1024 * 1024;

/**
 * Escape text for HTML/SVG/XML output.
 * @param {unknown} s
 * @returns {string}
 */
export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Neutralise untrusted text before it goes into generated Markdown (PR comments):
 * no raw HTML, no closing comments, no @-mentions that would notify people, one line.
 * @param {unknown} s
 * @returns {string}
 */
export function safeMd(s) {
  return String(s ?? '')
    .replace(/<(?=[a-zA-Z!/?])/g, '&lt;')
    .replace(/-->/g, '--&gt;')
    .replace(/@(?=[A-Za-z0-9])/g, '@​')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Markdown table cell. @param {unknown} s */
export const cell = (s) => safeMd(s).replace(/\|/g, '\\|');

/** Short stable hash (hex). @param {string} s */
export function shortHash(s) {
  return createHash('sha256').update(String(s), 'utf8').digest('hex').slice(0, 7);
}

/** Today's date as YYYY-MM-DD (SPEC_DRIFT_DATE overrides it for reproducible output). */
export function today() {
  const fixed = process.env.SPEC_DRIFT_DATE;
  if (fixed && /^\d{4}-\d{2}-\d{2}$/.test(fixed)) return fixed;
  return new Date().toISOString().slice(0, 10);
}

/** Pluralise. @param {number} n @param {string} one @param {string} [many] */
export function pl(n, one, many) {
  return n === 1 ? one : (many ?? `${one}s`);
}

/** POSIX path. @param {string} p */
export const posix = (p) => String(p).replace(/\\/g, '/');
