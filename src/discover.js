// Find the spec a change claims to implement: --spec, a link or path in the PR body,
// a `Spec:` trailer in commit messages, or a spec file touched by the diff.
import { posix } from './util.js';

const SPEC_EXT = /\.(md|markdown|mdx|txt|feature)$/i;
const SPEC_DIR = /(^|\/)(specs?|prds?|docs\/(specs?|prds?|requirements|rfcs?)|requirements|rfcs?)\//i;

/**
 * Candidate spec references in free text (PR body or commit messages), most explicit first.
 * Recognises `Spec: path`, `PRD: path` trailers, Markdown links to spec files, and bare paths.
 * @param {string} text
 * @returns {{ref: string, how: string}[]}
 */
export function specRefs(text) {
  const s = String(text ?? '');
  /** @type {{ref: string, how: string}[]} */ const out = [];
  const add = (/** @type {string} */ ref, /** @type {string} */ how) => {
    const r = posix(ref.trim().replace(/^<|>$/g, '').replace(/[#?].*$/, '').replace(/[),.;:]+$/, ''));
    if (r && !out.some((x) => x.ref === r)) out.push({ ref: r, how });
  };
  for (const m of s.matchAll(/^\s*(?:spec|prd|specification|requirements)\s*:\s*(\S+)\s*$/gim)) add(m[1], 'Spec: trailer');
  for (const m of s.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) if (SPEC_EXT.test(m[1].replace(/[#?].*$/, '')) || /\/blob\/[^/]+\/.+\.(md|feature)/.test(m[1])) add(blobPath(m[1]), 'link in PR description');
  for (const m of s.matchAll(/(?:^|[\s(`'"])((?:\.\/)?[\w.-]+(?:\/[\w.-]+)+\.(?:md|markdown|feature))\b/gim)) add(m[1], 'path in PR description');
  return out;
}

/** GitHub blob URL → repo-relative path; other URLs unchanged. @param {string} url */
function blobPath(url) {
  const m = /^https?:\/\/github\.com\/[^/]+\/[^/]+\/blob\/[^/]+\/(.+)$/.exec(url);
  return m ? decodeURIComponent(m[1]) : url.replace(/^\.\//, '');
}

/**
 * Pick a spec path.
 * @param {{prBody?: string, commits?: string, changedFiles?: string[], exists: (p: string) => boolean}} o
 * @returns {{path: string, how: string}|null}
 */
export function findSpec(o) {
  const refs = [...specRefs(o.commits ?? '').map((r) => ({ ...r, how: r.how === 'Spec: trailer' ? 'Spec: trailer in a commit message' : r.how.replace('PR description', 'a commit message') })), ...specRefs(o.prBody ?? '')];
  // Trailers first (most explicit), then links, then bare paths.
  const rank = (/** @type {string} */ how) => (how.startsWith('Spec:') ? 0 : how.startsWith('link') ? 1 : 2);
  refs.sort((a, b) => rank(a.how) - rank(b.how));
  for (const r of refs) if (!/^https?:/.test(r.ref) && o.exists(r.ref)) return { path: r.ref, how: r.how };
  const touched = (o.changedFiles ?? []).filter((f) => SPEC_EXT.test(f) && SPEC_DIR.test(f) && o.exists(f));
  if (touched.length === 1) return { path: touched[0], how: 'the only spec file changed in the diff' };
  return null;
}

/**
 * Requirement IDs the PR description says it implements ("Implements INV-1 to INV-9, INV-11").
 * Ranges ("INV-1 to INV-9", "INV-1..9", "INV-1 – INV-9") are expanded.
 * Sentences that defer work ("comes in the next PR", "not included", "follow-up") are ignored.
 * @param {string} text
 * @param {string[]} known requirement IDs in the spec
 * @returns {Set<string>}
 */
export function claimedIds(text, known) {
  const ids = new Set(known);
  /** @type {Set<string>} */ const out = new Set();
  const sentences = String(text ?? '').split(/(?<=[.!?\n])\s+/);
  for (const s of sentences) {
    if (/\b(next|later|follow[- ]?up|future|not (?:included|covered|in this)|out of scope|todo|deferred|separate)\b/i.test(s)) continue;
    for (const m of s.matchAll(/\b([A-Z][A-Z0-9]{0,9})-(\d{1,4})\s*(?:to|through|thru|\.\.|–|-)\s*(?:\1-)?(\d{1,4})\b/g)) {
      const a = Number(m[2]);
      const b = Number(m[3]);
      if (b >= a && b - a <= 200) for (let k = a; k <= b; k++) if (ids.has(`${m[1]}-${k}`)) out.add(`${m[1]}-${k}`);
    }
    for (const m of s.matchAll(/\b([A-Z][A-Z0-9]{0,9}-\d{1,4})\b/g)) if (ids.has(m[1])) out.add(m[1]);
  }
  return out;
}
