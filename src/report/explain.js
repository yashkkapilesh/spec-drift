// Plain-English explanations shared by the HTML, Markdown and terminal reports.
import { pl } from '../util.js';
import { inUnitOf, nominal } from '../numbers.js';
import { failing, measured, pct } from './finding.js';

/** @typedef {import('../inspect.js').Report} Report */
/** @typedef {import('../inspect.js').Characteristic} Characteristic */
/** @typedef {import('../map.js').Evidence} Evidence */

/**
 * The fix for an out-of-tolerance requirement, in plain words.
 * @param {Characteristic} c
 */
export function fixFor(c) {
  const m = failing(c);
  if (!m) return `Check ${c.req.id} against the change and update the code or the spec.`;
  const back = m.previous && inUnitOf(m.previous.base, m.quantity) === inUnitOf(m.quantity.base, m.quantity) ? 'back ' : '';
  return `Set ${m.constant} ${back}to ${nominal(m.quantity)}, or, if ${measured(m)} is the new decision, update ${c.req.id} in the spec in this PR so the two agree.`;
}

const KIND_WORDS = /** @type {Record<string,string>} */ ({ id: 'ID', identifier: 'name', route: 'route', terms: 'terms', name: 'function name', test: 'test name', path: 'file path', constant: 'constant', claimed: 'PR description' });

/**
 * Why a chunk maps to a requirement, e.g. "route /api/invites/:id; shares revok, pend".
 * @param {Evidence} e
 */
export function evidenceWords(e) {
  const parts = [];
  for (const s of e.signals) {
    if (s.kind === 'path' || s.kind === 'claimed' || s.kind === 'name') continue;
    parts.push(s.detail.replace(/^shares /, 'shares the terms '));
  }
  const label = e.label && !parts.some((p) => p.includes(e.label)) ? `${e.label}: ` : '';
  return `${label}${parts.join('; ') || e.signals.map((s) => KIND_WORDS[s.kind]).join(', ')}`;
}

/**
 * "Fidelity = 10 in tolerance / (10 + 1 out of tolerance + 2 unspecified files) = 77%".
 * @param {Report} r
 */
export function scoreSentence(r) {
  const s = r.summary;
  const terms = [`${s.covered}`, `${s.contradicted} out of tolerance`, `${s.unspecified} unspecified ${pl(s.unspecified, 'file')}`];
  if (r.options.expectAll) terms.push(`${s.untouched} not touched`);
  return `Spec fidelity = ${s.covered} in tolerance / (${terms.join(' + ')}) = ${pct(s.fidelity)}`;
}
