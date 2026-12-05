// The words of the report: the finding (used as the title everywhere), the lede and labels.
import { pl } from '../util.js';
import { inUnitOf, nominal } from '../numbers.js';

/** @typedef {import('../inspect.js').Report} Report */
/** @typedef {import('../inspect.js').Characteristic} Characteristic */
/** @typedef {import('../map.js').Measurement} Measurement */

/** The first failing measurement of a characteristic. @param {Characteristic} c */
export const failing = (c) => c.measurements.find((m) => !m.pass) ?? null;

/** "7 days" for a measurement. @param {Measurement} m */
export const measured = (m) => inUnitOf(m.base, m.quantity);

/**
 * The finding, as a sentence. It is the title of every surface.
 * @param {Report} r
 */
export function finding(r) {
  const s = r.summary;
  const bad = r.characteristics.filter((c) => c.status === 'contradicted');
  if (bad.length === 1) return `${bad[0].req.id} is out of tolerance`;
  if (bad.length > 1) return `${bad.length} requirements are out of tolerance`;
  if (s.unspecified) return `${s.unspecified} ${pl(s.unspecified, 'file changes', 'files change')} behaviour the spec does not describe`;
  if (s.covered) return `Built as specified: ${s.covered} of ${s.requirements} ${pl(s.requirements, 'requirement')} in tolerance`;
  if (s.requirements) return `This change touches none of the ${s.requirements} ${pl(s.requirements, 'requirement')}`;
  return 'No requirements found in the spec';
}

/**
 * What was measured for each out-of-tolerance requirement, as plain sentences.
 * @param {Characteristic} c
 */
export function deviation(c) {
  const m = failing(c);
  if (!m) return '';
  const was = m.previous ? ` (it was ${inUnitOf(m.previous.base, m.quantity)})` : '';
  return `The spec says ${nominal(m.quantity)}; this change sets ${m.constant} to ${measured(m)}${was}.`;
}

/**
 * One or two sentences of context under the title.
 * @param {Report} r
 */
export function lede(r) {
  const s = r.summary;
  const bad = r.characteristics.filter((c) => c.status === 'contradicted');
  const lead = bad.length === 1 && failing(bad[0]) ? `${deviation(bad[0])} ` : '';
  if (!s.contradicted && !s.unspecified && !s.untouched && s.covered) {
    return `Every requirement the change touches is in tolerance${s.measured ? `, including ${s.measured} measured ${pl(s.measured, 'value')}` : ''}, and no file changes behaviour the spec does not describe.`;
  }
  const parts = [`${s.covered} ${pl(s.covered, 'requirement is', 'requirements are')} in tolerance`];
  if (s.contradicted && !lead) parts.push(`${s.contradicted} out of tolerance`);
  if (s.unspecified) parts.push(`${s.unspecified} ${pl(s.unspecified, 'file has', 'files have')} changes no requirement describes`);
  if (s.untouched) parts.push(`${s.untouched} ${pl(s.untouched, 'was', 'were')} not touched${r.options.expectAll ? ' (counted)' : ''}`);
  return `${lead}${cap(joinAnd(parts))}.`;
}

/** @param {string} s */
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** @param {string[]} xs */
export function joinAnd(xs) {
  if (xs.length <= 1) return xs.join('');
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

/** "77%" or "n/a". @param {number|null} f */
export const pct = (f) => (f === null ? 'n/a' : `${f}%`);

/** Short human label of a status. @param {Characteristic['status']} st */
export function statusLabel(st) {
  return st === 'covered' ? 'In tolerance' : st === 'contradicted' ? 'Out of tolerance' : 'Not touched';
}

/** Result word used on the inspection sheet. @param {Characteristic} c */
export function resultWord(c) {
  return c.status === 'covered' ? 'Accept' : c.status === 'contradicted' ? 'Reject' : 'Not inspected';
}

/**
 * Nominal and measured strings for the sheet's columns.
 * Variable characteristics (numbers in the spec) show values; attributes show go / no-go wording.
 * @param {Characteristic} c
 * @returns {{nominal: string, measured: string, variable: boolean}}
 */
export function columns(c) {
  const m = failing(c) ?? c.measurements[0] ?? null;
  const q = m?.quantity ?? c.req.quantities[0] ?? null;
  if (q) {
    return {
      nominal: nominalShort(q),
      measured: m ? measured(m) : c.status === 'untouched' ? 'Not measured' : 'No value in diff',
      variable: !!m,
    };
  }
  return { nominal: 'Present', measured: c.status === 'untouched' ? 'Not inspected' : c.status === 'covered' ? 'Present' : 'Changed', variable: false };
}

/** "≤ 50 invites", "14 days", "≥ 12 characters". @param {import('../numbers.js').Quantity} q */
export function nominalShort(q) {
  const u = q.unit === '%' ? '%' : q.unit === 'count' ? '' : ` ${q.unit}`;
  return `${q.op === 'max' ? '≤ ' : q.op === 'min' ? '≥ ' : ''}${q.value}${u}`;
}

/** Where the spec was found, as a phrase. @param {Report} r */
export function source(r) {
  return `${r.change} against ${r.specPath}`;
}

/** Disposition, in inspection vocabulary. @param {Report} r */
export function disposition(r) {
  const s = r.summary;
  if (s.contradicted) return 'Hold for rework';
  if (s.unspecified) return 'Review';
  if (s.covered) return 'Accept';
  return 'Nothing to inspect';
}
