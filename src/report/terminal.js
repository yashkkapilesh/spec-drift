// Terminal report. 80 columns, restrained colour (teal-ish cyan for the headline number,
// red for out of tolerance, yellow for unspecified), NO_COLOR aware via o.color.
import { pl } from '../util.js';
import { finding, columns, failing, measured, nominalShort } from './finding.js';
import { deviationRatio } from './sheet.js';
import { fixFor } from './explain.js';
import { inUnitOf } from '../numbers.js';

/** @typedef {import('../inspect.js').Report} Report */
/** @typedef {import('../inspect.js').Characteristic} Characteristic */

export const COLS = 80;

/** @param {boolean} on */
export function palette(on) {
  /** @param {string} code */
  const c = (code) => (/** @type {string} */ s) => (on && s ? `\x1b[${code}m${s}\x1b[0m` : s);
  return { bold: c('1'), dim: c('2'), red: c('31'), yellow: c('33'), teal: c('36'), boldTeal: c('1;36'), boldRed: c('1;31') };
}

/**
 * Word-wrap to width; long words are hard-split.
 * @param {string} s @param {number} width
 */
export function wrapCols(s, width) {
  const words = String(s).replace(/\s+/g, ' ').trim().split(' ');
  /** @type {string[]} */ const lines = [];
  let cur = '';
  for (let w of words) {
    while (w.length > width) {
      if (cur) {
        lines.push(cur);
        cur = '';
      }
      lines.push(w.slice(0, width));
      w = w.slice(width);
    }
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= width) cur += ' ' + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

/**
 * Shorten to n columns with an ellipsis (end, or middle for paths).
 * @param {string} s @param {number} n @param {boolean} [middle]
 */
export function clip(s, n, middle = false) {
  const t = String(s);
  if ([...t].length <= n) return t;
  if (!middle) return t.slice(0, n - 1).replace(/\s+$/, '') + '…';
  const head = Math.ceil((n - 1) / 2);
  return t.slice(0, head) + '…' + t.slice(t.length - (n - 1 - head));
}

/** Pad by visible length. @param {string} s @param {number} n */
const pad = (s, n) => s + ' '.repeat(Math.max(0, n - [...s].length));

const GAUGE_W = 11;

/**
 * Text gauge: tolerance band (━), axis (─), nominal (┼) and the measured pointer (●).
 * Attributes print "go", "no go" or "·".
 * @param {Characteristic} c
 * @param {ReturnType<typeof palette>} p
 */
export function textGauge(c, p) {
  const m = failing(c) ?? c.measurements[0] ?? null;
  const q = m?.quantity ?? c.req.quantities[0] ?? null;
  if (!q) return { plain: c.status === 'covered' ? 'go' : c.status === 'contradicted' ? 'no go' : '·', paint: c.status === 'untouched' ? p.dim : (/** @type {string} */ s) => s };
  const mid = (GAUGE_W - 1) / 2;
  const cells = [...Array(GAUGE_W)].map((_, i) => {
    const inBand = q.op === 'max' ? i <= mid : q.op === 'min' ? i >= mid : i === mid;
    return i === mid ? '┼' : inBand ? '━' : '─';
  });
  let at = -1;
  if (m) {
    at = Math.round(mid + deviationRatio(m.base, m.quantity.base) * mid);
    cells[at] = '●';
  }
  const plain = cells.join('');
  return {
    plain,
    paint: (/** @type {string} */ s) => {
      if (at < 0) return p.dim(s);
      const ch = [...s];
      const dot = m && !m.pass ? p.boldRed('●') : p.teal('●');
      return p.dim(ch.slice(0, at).join('')) + dot + p.dim(ch.slice(at + 1).join(''));
    },
  };
}

/**
 * Human terminal report.
 * @param {Report} r
 * @param {{color?: boolean, verbose?: boolean}} [o]
 */
export function toTerminal(r, o = {}) {
  const p = palette(!!o.color);
  const s = r.summary;
  const out = [];
  out.push(`${p.bold('spec-drift')}  ${clip(r.title, COLS - 12)}`);
  out.push(p.dim(clip(`${r.change} against ${r.specPath} (${r.specFound})`, COLS, true)), '');
  out.push(p.bold(clip(finding(r), COLS)));
  const fid = s.fidelity === null ? 'n/a' : `${s.fidelity}%`;
  const facts = `Spec fidelity ${fid}. ${s.covered} in tolerance, ${s.contradicted} out of tolerance, ${s.unspecified} unspecified ${pl(s.unspecified, 'file')}, ${s.untouched} untouched.`;
  const wrapped = wrapCols(facts, COLS);
  wrapped[0] = wrapped[0].replace(`Spec fidelity ${fid}.`, `Spec fidelity ${p.boldTeal(fid)}.`);
  out.push(...wrapped, '');

  if (r.characteristics.length) {
    const reqW = COLS - (2 + 3 + 1 + 8 + 1 + 2 + GAUGE_W + 2 + 13);
    out.push(p.dim(`  ${'No.'.padStart(3)} ${pad('ID', 8)} ${pad('Requirement', reqW)}  ${pad('Gauge', GAUGE_W)}  Result`));
    for (const c of r.characteristics) {
      const g = textGauge(c, p);
      const res = c.status === 'covered' ? 'accept' : c.status === 'contradicted' ? p.boldRed('reject') : p.dim('not inspected');
      const text = clip(c.req.text, reqW);
      const row = `  ${String(c.n).padStart(3)} ${pad(clip(c.req.id, 8), 8)} ${c.status === 'untouched' ? p.dim(pad(text, reqW)) : pad(text, reqW)}  ${g.paint(pad(g.plain, GAUGE_W))}  ${res}`;
      out.push(row);
      const cols = columns(c);
      if (cols.variable) {
        const line = `nominal ${cols.nominal}, measured ${cols.measured}`;
        out.push(' '.repeat(15) + (c.status === 'contradicted' ? p.red(line) : p.dim(line)));
      }
    }
    out.push('');
  }

  const bad = r.characteristics.filter((c) => c.status === 'contradicted');
  if (bad.length) {
    out.push(`${p.bold('Out of tolerance')}  ${p.red(String(bad.length))}`, '');
    for (const c of bad) {
      out.push(...hang(`  ${pad(c.req.id, 8)}`, 10, c.req.text));
      for (const m of c.measurements.filter((x) => !x.pass)) {
        out.push(`          ${pad('spec', 6)}${pad(nominalShort(m.quantity), 16)}${p.dim(clip(`${r.specPath}:${c.req.line}`, COLS - 32, true))}`);
        out.push(`          ${pad('code', 6)}${p.red(pad(measured(m), 16))}${p.dim(clip(`${m.file}:${m.line}${m.previous ? `  (was ${inUnitOf(m.previous.base, m.quantity)})` : ''}`, COLS - 32, true))}`);
      }
      out.push(...hang(' '.repeat(10), 10, `Fix: ${fixFor(c)}`, p.dim), '');
    }
  }
  if (r.unspecified.length) {
    out.push(`${p.bold('Changed but not in the spec')}  ${p.yellow(String(r.unspecified.length))}`, '');
    r.unspecified.forEach((u, i) => {
      out.push(`  ${pad(`U${i + 1}`, 4)}${clip(u.file, 50, true)}  ${p.dim(`${u.status === 'added' ? 'new file' : u.status}, ${u.lines} ${pl(u.lines, 'line')}`)}`);
      for (const ch of u.chunks.slice(0, o.verbose ? 20 : 3)) out.push(p.dim(`      ${clip(ch.label, 50)}  L${ch.start}${ch.end > ch.start ? `-${ch.end}` : ''}`));
    });
    out.push('');
  }
  const untouched = r.characteristics.filter((c) => c.status === 'untouched');
  if (untouched.length) {
    const note = r.options.expectAll ? 'counted against fidelity (--expect-all).' : 'not counted; add --expect-all to count them.';
    out.push(...hang(`${p.bold('Not touched')}  ${pad(String(untouched.length), 4)}`, 17, `${untouched.map((c) => c.req.id).join(', ')}: ${note}`, p.dim));
  }
  if (r.claimedMissing.length) out.push(...hang(`${p.yellow('Claimed')}${' '.repeat(10)}`, 17, `The PR description names ${r.claimedMissing.join(', ')}, but no changed code maps to ${r.claimedMissing.length === 1 ? 'it' : 'them'}.`));
  if (r.specChanged) out.push(...hang(`${p.dim('Spec changed')}${' '.repeat(5)}`, 17, `${r.specChanged.file} is edited in this change (+${r.specChanged.added} -${r.specChanged.removed}).`, p.dim));
  if (r.llm?.length) {
    out.push('', `${p.bold('Review notes')}  ${p.dim('LLM, unverified, does not change the score')}`);
    for (const n of r.llm) out.push(...hang(`  ${pad(clip(n.target, 14), 16)}`, 18, n.note));
  }
  return out.join('\n');
}

/**
 * Hanging indent.
 * @param {string} lead @param {number} leadWidth @param {string} body @param {(s: string) => string} [paint]
 */
function hang(lead, leadWidth, body, paint = (s) => s) {
  return wrapCols(body, COLS - leadWidth).map((l, i) => (i ? ' '.repeat(leadWidth) : lead) + paint(l));
}

