// The signature object: a machinist's inspection report (first-article inspection sheet).
// Each requirement is a ballooned characteristic. Numbers in the spec are variable
// characteristics, drawn as a gauge with the tolerance band and a pointer at the measured
// value. Everything else is an attribute, checked go / no-go. White line work on steel teal.
import { esc, pl, today } from '../util.js';
import { columns, disposition, resultWord } from './finding.js';
import { truncate, textWidth } from './text.js';

/** @typedef {import('../inspect.js').Report} Report */
/** @typedef {import('../inspect.js').Characteristic} Characteristic */
/** @typedef {import('../inspect.js').Unspecified} Unspecified */

export const INK = { field: '#0F766E', fieldDark: '#0B5550', hold: '#FFE58F', soft: 0.8, faint: 0.38 };
const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

/**
 * @param {number} x @param {number} y @param {string} s
 * @param {{size?: number, weight?: number, fill?: string, opacity?: number, anchor?: 'start'|'middle'|'end', mono?: boolean}} [o]
 */
export function text(x, y, s, o = {}) {
  const a = [`x="${r1(x)}"`, `y="${r1(y)}"`, `font-size="${o.size ?? 14}"`];
  if (o.weight && o.weight !== 400) a.push(`font-weight="${o.weight}"`);
  a.push(`fill="${o.fill ?? '#fff'}"`);
  if (o.opacity !== undefined && o.opacity < 1) a.push(`fill-opacity="${o.opacity}"`);
  if (o.anchor && o.anchor !== 'start') a.push(`text-anchor="${o.anchor}"`);
  if (o.mono) a.push(`font-family='${MONO}'`);
  return `<text ${a.join(' ')}>${esc(s)}</text>`;
}

/** @param {number} n */
const r1 = (n) => Math.round(n * 10) / 10;

/**
 * Inspection balloon: a circled characteristic number.
 * @param {number} cx @param {number} cy @param {string} label
 * @param {{r?: number, size?: number, dashed?: boolean, fill?: string}} [o]
 */
export function balloon(cx, cy, label, o = {}) {
  const r = o.r ?? 12;
  const size = o.size ?? (label.length > 2 ? 10 : 12);
  return `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r}" fill="none" stroke="${o.fill ?? '#fff'}" stroke-width="1.25"${o.dashed ? ' stroke-dasharray="2.5 2"' : ''}/>${text(cx, cy + size * 0.36, label, { size, weight: 700, anchor: 'middle', fill: o.fill })}`;
}

/** Result marks (the subset font has no check or cross glyphs, so they are drawn). */
export const mark = {
  /** @param {number} x @param {number} y @param {number} s @param {string} c */
  accept: (x, y, s, c) => `<path d="M${r1(x)} ${r1(y + s * 0.55)}l${r1(s * 0.32)} ${r1(s * 0.32)}l${r1(s * 0.62)} ${r1(-s * 0.74)}" fill="none" stroke="${c}" stroke-width="${r1(Math.max(1.6, s * 0.14))}" stroke-linecap="round" stroke-linejoin="round"/>`,
  /** @param {number} x @param {number} y @param {number} s @param {string} c */
  reject: (x, y, s, c) => `<path d="M${r1(x + s * 0.12)} ${r1(y + s * 0.12)}l${r1(s * 0.76)} ${r1(s * 0.76)}M${r1(x + s * 0.88)} ${r1(y + s * 0.12)}l${r1(-s * 0.76)} ${r1(s * 0.76)}" stroke="${c}" stroke-width="${r1(Math.max(1.8, s * 0.16))}" stroke-linecap="round"/>`,
  /** @param {number} x @param {number} y @param {number} s @param {string} c */
  none: (x, y, s, c) => `<path d="M${r1(x + s * 0.15)} ${r1(y + s * 0.5)}h${r1(s * 0.7)}" stroke="${c}" stroke-opacity="${INK.faint + 0.3}" stroke-width="1.6" stroke-linecap="round"/>`,
  /** @param {number} x @param {number} y @param {number} s @param {string} c */
  unspec: (x, y, s, c) => `<path d="M${r1(x + s / 2)} ${r1(y + s * 0.06)}l${r1(s * 0.44)} ${r1(s * 0.44)}l${r1(-s * 0.44)} ${r1(s * 0.44)}l${r1(-s * 0.44)} ${r1(-s * 0.44)}z" fill="none" stroke="${c}" stroke-width="1.8" stroke-linejoin="round"/>`,
};

/**
 * Deviation of a measured base value from nominal, as -1..1 of the gauge half-width.
 * @param {number} base @param {number} nominalBase
 */
export function deviationRatio(base, nominalBase) {
  if (nominalBase === 0) return base === 0 ? 0 : Math.sign(base);
  return Math.max(-1, Math.min(1, (base - nominalBase) / Math.abs(nominalBase)));
}

/**
 * The gauge for one characteristic: a variable gauge with tolerance band and pointer,
 * or a go / no-go pair for attributes.
 * @param {Characteristic} c
 * @param {number} x @param {number} y  top-left
 * @param {number} w
 * @param {{h?: number, labels?: boolean}} [o]
 */
export function gauge(c, x, y, w, o = {}) {
  const h = o.h ?? 20;
  const m = c.measurements.find((z) => !z.pass) ?? c.measurements[0] ?? null;
  const q = m?.quantity ?? c.req.quantities[0] ?? null;
  const untouched = c.status === 'untouched';
  if (q) {
    const cx = x + w / 2;
    const ay = y + h * 0.7;
    const op = untouched ? INK.faint : 1;
    const band = q.op === 'max' ? [x, cx] : q.op === 'min' ? [cx, x + w] : [cx - Math.max(3, w * 0.035), cx + Math.max(3, w * 0.035)];
    const parts = [
      `<rect x="${r1(band[0])}" y="${r1(ay - 5)}" width="${r1(band[1] - band[0])}" height="10" fill="#fff" fill-opacity="${untouched ? 0.1 : 0.24}"/>`,
      `<path d="M${r1(x)} ${r1(ay)}H${r1(x + w)}M${r1(x)} ${r1(ay - 4)}v8M${r1(x + w)} ${r1(ay - 4)}v8M${r1(cx)} ${r1(ay - 8)}v16" stroke="#fff" stroke-opacity="${op}" stroke-width="1.25"/>`,
    ];
    if (m) {
      const px = cx + (deviationRatio(m.base, m.quantity.base) * w) / 2;
      const col = m.pass ? '#fff' : INK.hold;
      parts.push(`<path d="M${r1(px - 6)} ${r1(y)}h12l-6 ${r1(h * 0.7 - 3)}z" fill="${col}"/>`);
      if (m.previous) {
        const ox = cx + (deviationRatio(m.previous.base, m.quantity.base) * w) / 2;
        parts.push(`<path d="M${r1(ox - 5)} ${r1(y + 1)}h10l-5 ${r1(h * 0.7 - 5)}z" fill="none" stroke="#fff" stroke-opacity="0.7" stroke-width="1" stroke-dasharray="2 1.5"/>`);
      }
    }
    return parts.join('');
  }
  return plugGauge(x, y + h / 2 + 2, w, c.status === 'covered' ? 'go' : c.status === 'contradicted' ? 'nogo' : 'none');
}

/**
 * A go / no-go plug gauge: the long "go" pin, a knurled handle and the short "no go" pin.
 * The pin that decided the check is filled.
 * @param {number} x @param {number} cy centre line @param {number} w
 * @param {'go'|'nogo'|'none'} state
 */
export function plugGauge(x, cy, w, state) {
  const faint = state === 'none';
  const so = faint ? INK.faint : 0.85;
  const dash = faint ? ' stroke-dasharray="3 2"' : '';
  const goW = w * 0.34;
  const hx = x + goW + 2;
  const hw = w * 0.4;
  const nx = hx + hw + 2;
  const nw = x + w - nx;
  const pin = (/** @type {number} */ px, /** @type {number} */ pw, /** @type {boolean} */ on, /** @type {string} */ col) =>
    on ? `<rect x="${r1(px)}" y="${r1(cy - 4)}" width="${r1(pw)}" height="8" fill="${col}"/>` : `<rect x="${r1(px + 0.5)}" y="${r1(cy - 3.5)}" width="${r1(pw - 1)}" height="7" fill="none" stroke="#fff" stroke-opacity="${so}" stroke-width="1"${dash}/>`;
  const knurl = [0.25, 0.5, 0.75].map((f) => `M${r1(hx + hw * f)} ${r1(cy - 4)}v8`).join('');
  return [
    pin(x, goW, state === 'go', '#fff'),
    `<rect x="${r1(hx + 0.5)}" y="${r1(cy - 7.5)}" width="${r1(hw - 1)}" height="15" rx="2" fill="none" stroke="#fff" stroke-opacity="${so}" stroke-width="1.25"${dash}/>`,
    `<path d="${knurl}" stroke="#fff" stroke-opacity="${faint ? INK.faint : 0.5}" stroke-width="1"/>`,
    pin(nx, nw, state === 'nogo', INK.hold),
  ].join('');
}

/**
 * Result mark and word.
 * @param {Characteristic} c @param {number} x @param {number} y baseline @param {number} size
 * @param {{word?: boolean, anchorEnd?: number}} [o]
 */
function result(c, x, y, size, o = {}) {
  const word = resultWord(c);
  const fill = c.status === 'contradicted' ? INK.hold : '#fff';
  const s = size + 2;
  const icon = c.status === 'covered' ? mark.accept : c.status === 'contradicted' ? mark.reject : mark.none;
  const wordW = o.word === false ? 0 : textWidth(word, size, 600);
  const x0 = o.anchorEnd !== undefined ? o.anchorEnd - wordW - s - 8 : x;
  const parts = [icon(x0, y - s * 0.85, s, fill)];
  if (o.word !== false) parts.push(text(x0 + s + 8, y, word, { size, weight: c.status === 'untouched' ? 400 : 600, fill, opacity: c.status === 'untouched' ? INK.soft : 1 }));
  return parts.join('');
}

/**
 * Rows to draw: every requirement in spec order, capped for very long specs, then unspecified files.
 * @param {Report} r
 * @param {number} cap   max requirement rows
 */
export function sheetRows(r, cap) {
  const all = r.characteristics;
  /** @type {Characteristic[]} */ let shown = all;
  let hidden = 0;
  if (all.length > cap) {
    const keep = new Set(all.filter((c) => c.status !== 'untouched').slice(0, cap - 1).map((c) => c.n));
    for (const c of all) if (keep.size < cap - 1 && !keep.has(c.n)) keep.add(c.n);
    shown = all.filter((c) => keep.has(c.n));
    hidden = all.length - shown.length;
  }
  return { shown, hidden };
}

/**
 * @typedef {object} Cell
 * @property {string} label
 * @property {string} value
 * @property {boolean} [mono]
 * @property {number} span   share of the row width
 * @property {boolean} [hold]
 */

/**
 * The inspection report's header block (part, drawing, inspected change, date, disposition).
 * @param {number} x @param {number} y @param {number} w
 * @param {Cell[][]} rows
 * @param {{rowH: number, labelSize: number, valueSize: number}} o
 */
export function headerBlock(x, y, w, rows, o) {
  const out = [`<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${o.rowH * rows.length}" fill="none" stroke="#fff" stroke-width="1.5"/>`];
  rows.forEach((row, ri) => {
    const ry = y + ri * o.rowH;
    if (ri) out.push(`<path d="M${r1(x)} ${r1(ry)}H${r1(x + w)}" stroke="#fff" stroke-width="1"/>`);
    let cx = x;
    row.forEach((cell, ci) => {
      const cw = w * cell.span;
      if (ci) out.push(`<path d="M${r1(cx)} ${r1(ry)}V${r1(ry + o.rowH)}" stroke="#fff" stroke-width="1"/>`);
      const pad = 12;
      out.push(text(cx + pad, ry + o.labelSize + 8, cell.label, { size: o.labelSize, opacity: INK.soft }));
      const vs = o.valueSize;
      const v = cell.mono ? truncateMiddle(cell.value, cw - 2 * pad, vs * 0.62) : truncate(cell.value, cw - 2 * pad, vs, 600);
      out.push(text(cx + pad, ry + o.rowH - 12, v, { size: vs, weight: cell.mono ? 400 : 600, mono: cell.mono, fill: cell.hold ? INK.hold : '#fff' }));
      cx += cw;
    });
  });
  return out.join('');
}

/**
 * Middle-truncate monospace text (paths) to a pixel width.
 * @param {string} s @param {number} w @param {number} charW
 */
export function truncateMiddle(s, w, charW) {
  const max = Math.max(4, Math.floor(w / charW));
  const t = String(s);
  if (t.length <= max) return t;
  const head = Math.ceil((max - 1) * 0.35);
  return `${t.slice(0, head)}…${t.slice(t.length - (max - 1 - head))}`;
}

/** @param {Report} r */
function blockCells(r) {
  return {
    part: { label: 'Part (spec)', value: r.title, span: 1 },
    drawing: { label: 'Drawing', value: r.specPath, mono: true, span: 1 },
    change: { label: 'Inspected', value: r.change, span: 1 },
    date: { label: 'Date', value: today(), span: 1 },
    disp: { label: 'Disposition', value: disposition(r), span: 1, hold: r.summary.contradicted > 0 || r.summary.unspecified > 0 },
  };
}

/** Accessible description of the sheet. @param {Report} r */
export function sheetLabel(r) {
  const s = r.summary;
  return `Inspection sheet: ${s.requirements} ${pl(s.requirements, 'requirement')}; ${s.covered} accepted, ${s.contradicted} rejected, ${s.untouched} not inspected; ${s.unspecified} ${pl(s.unspecified, 'file')} changed without a requirement.`;
}

/**
 * Wide inspection sheet (desktop), 1120 wide.
 * @param {Report} r
 */
export function wideSheet(r) {
  const W = 1120;
  const P = 24;
  const rowH = 34;
  const { shown, hidden } = sheetRows(r, 30);
  const cells = blockCells(r);
  const out = [];
  out.push(headerBlock(0.75, 0.75, W - 1.5, [[{ ...cells.part, span: 0.27 }, { ...cells.drawing, span: 0.27 }, { ...cells.change, span: 0.14 }, { ...cells.date, span: 0.12 }, { ...cells.disp, span: 0.2 }]], { rowH: 60, labelSize: 13, valueSize: 15 }));
  const col = { balloon: P + 14, id: P + 38, text: P + 116, textW: 396, nominal: 552, measured: 674, gauge: 812, gaugeW: 132, result: 976 };
  let y = 60 + 40;
  const heads = [
    [col.balloon, 'No.', 'middle'],
    [col.id, 'Requirement', 'start'],
    [col.nominal, 'Nominal (spec)', 'start'],
    [col.measured, 'Measured (code)', 'start'],
    [col.gauge, 'Deviation', 'start'],
    [col.result, 'Result', 'start'],
  ];
  for (const [x, s, a] of heads) out.push(text(/** @type {number} */ (x), y - 14, /** @type {string} */ (s), { size: 13, opacity: INK.soft, anchor: /** @type {any} */ (a) }));
  out.push(`<path d="M${P} ${y}H${W - P}" stroke="#fff" stroke-width="1.25"/>`);
  for (const c of shown) {
    const cy = y + rowH / 2;
    const base = cy + 5;
    const dim = c.status === 'untouched';
    const cols = columns(c);
    out.push(balloon(col.balloon, cy, String(c.n), { r: 12 }));
    out.push(text(col.id, base, c.req.id, { size: 13, mono: true, weight: 700, opacity: dim ? INK.soft : 1 }));
    out.push(text(col.text, base, truncate(c.req.text, col.textW, 14, 400), { size: 14, opacity: dim ? INK.soft : 1 }));
    out.push(text(col.nominal, base, truncate(cols.nominal, 116, 14, 600), { size: 14, weight: cols.variable || c.req.quantities.length ? 600 : 400, opacity: dim || !c.req.quantities.length ? INK.soft : 1 }));
    out.push(text(col.measured, base, truncate(cols.measured, 136, 14, 600), { size: 14, weight: cols.variable ? 700 : 400, fill: c.status === 'contradicted' ? INK.hold : '#fff', opacity: dim ? INK.soft : 1 }));
    out.push(gauge(c, col.gauge, cy - 11, col.gaugeW, { h: 20 }));
    out.push(result(c, col.result, base, 14));
    y += rowH;
    out.push(`<path d="M${P} ${y}H${W - P}" stroke="#fff" stroke-opacity="0.28" stroke-width="1"/>`);
  }
  if (hidden) {
    out.push(text(col.id, y + rowH / 2 + 5, `${hidden} more ${pl(hidden, 'requirement')} not touched by this change, listed below`, { size: 14, opacity: INK.soft }));
    y += rowH;
    out.push(`<path d="M${P} ${y}H${W - P}" stroke="#fff" stroke-opacity="0.28" stroke-width="1"/>`);
  }
  if (r.unspecified.length) {
    y += 44;
    out.push(text(col.id, y - 14, 'Changed without a drawing dimension: code the spec does not describe', { size: 13, opacity: INK.soft }));
    out.push(`<path d="M${P} ${y}H${W - P}" stroke="#fff" stroke-width="1.25"/>`);
    r.unspecified.slice(0, 8).forEach((u, i) => {
      const cy = y + rowH / 2;
      const base = cy + 5;
      out.push(balloon(col.balloon, cy, `U${i + 1}`, { r: 12, dashed: true }));
      out.push(text(col.id, base, truncateMiddle(u.file, col.text + col.textW - col.id, 13 * 0.62), { size: 13, mono: true, weight: 700 }));
      out.push(text(col.nominal, base, 'None', { size: 14, weight: 600, opacity: INK.soft }));
      out.push(text(col.measured, base, `+${u.lines} ${pl(u.lines, 'line')}`, { size: 14, weight: 700, fill: INK.hold }));
      out.push(`<rect x="${col.gauge}" y="${cy - 6}" width="${col.gaugeW}" height="12" fill="url(#sd-hatch)" stroke="#fff" stroke-opacity="0.5"/>`);
      out.push(mark.unspec(col.result, cy - 8, 16, INK.hold));
      out.push(text(col.result + 24, base, 'Unspecified', { size: 14, weight: 600, fill: INK.hold }));
      y += rowH;
      out.push(`<path d="M${P} ${y}H${W - P}" stroke="#fff" stroke-opacity="0.28" stroke-width="1"/>`);
    });
    if (r.unspecified.length > 8) {
      out.push(text(col.id, y + rowH / 2 + 5, `${r.unspecified.length - 8} more files, listed below`, { size: 14, opacity: INK.soft }));
      y += rowH;
    }
  }
  if (!r.characteristics.length) {
    out.push(text(W / 2, y + 40, 'No requirements found in the spec', { size: 16, anchor: 'middle', opacity: INK.soft }));
    y += 64;
  }
  // Legend.
  y += 36;
  const lg = [];
  let lx = P;
  const item = (/** @type {string} */ svg, /** @type {number} */ w, /** @type {string} */ label) => {
    lg.push(svg.replace(/__X__/g, String(lx)), text(lx + w + 8, y + 4, label, { size: 13, opacity: INK.soft }));
    lx += w + 8 + textWidth(label, 13) + 28;
  };
  item(`<rect x="__X__" y="${y - 5}" width="28" height="10" fill="#fff" fill-opacity="0.24"/><path d="M__X__ ${y}h28" stroke="#fff" stroke-width="1.25"/>`, 28, 'Tolerance band');
  lg.push(`<path d="M${lx + 2} ${y - 10}h12l-6 9z" fill="#fff"/>`, text(lx + 22, y + 4, 'Measured value', { size: 13, opacity: INK.soft }));
  lx += 22 + textWidth('Measured value', 13) + 28;
  lg.push(`<path d="M${lx + 2} ${y - 10}h10l-5 8z" fill="none" stroke="#fff" stroke-width="1" stroke-dasharray="2 1.5"/>`, text(lx + 22, y + 4, 'Value before this change', { size: 13, opacity: INK.soft }));
  lx += 22 + textWidth('Value before this change', 13) + 28;
  lg.push(plugGauge(lx, y - 1, 64, 'go'), text(lx + 72, y + 4, 'Go / no-go gauge: a requirement without a number', { size: 13, opacity: INK.soft }));
  out.push(...lg);
  const H = y + 32;
  const frame = `<rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" fill="none" stroke="#fff" stroke-width="1.5"/>`;
  return `<svg class="wide" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(sheetLabel(r))}">${defs()}${frame}${out.join('')}</svg>`;
}

/**
 * Narrow inspection sheet (phones), 360 wide: two lines per characteristic.
 * @param {Report} r
 */
export function narrowSheet(r) {
  const W = 360;
  const P = 12;
  const rowH = 58;
  const { shown, hidden } = sheetRows(r, 40);
  const cells = blockCells(r);
  const out = [];
  out.push(headerBlock(0.75, 0.75, W - 1.5, [[{ ...cells.part, span: 0.6 }, { ...cells.change, span: 0.4 }], [{ ...cells.drawing, span: 1 }], [{ ...cells.disp, span: 1 }]], { rowH: 54, labelSize: 13, valueSize: 14 }));
  let y = 54 * 3 + 16;
  out.push(`<path d="M${P} ${y}H${W - P}" stroke="#fff" stroke-width="1.25"/>`);
  for (const c of shown) {
    const dim = c.status === 'untouched';
    const cols = columns(c);
    const l1 = y + 22;
    out.push(balloon(P + 14, l1 - 5, String(c.n), { r: 12 }));
    out.push(text(P + 36, l1, c.req.id, { size: 13, mono: true, weight: 700, opacity: dim ? INK.soft : 1 }));
    out.push(result(c, 0, l1, 13, { anchorEnd: W - P }));
    let ly = l1 + 22;
    if (cols.variable) {
      out.push(text(P + 36, ly, truncate(`${cols.nominal} specified, ${cols.measured} measured`, W - 2 * P - 48, 13, 600), { size: 13, weight: 600, fill: c.status === 'contradicted' ? INK.hold : '#fff' }));
      ly += 20;
    }
    out.push(text(P + 36, ly, truncate(c.req.text, W - 2 * P - 48, 13, 400), { size: 13, opacity: dim ? INK.soft : 0.92 }));
    y = ly + 14;
    out.push(`<path d="M${P} ${y}H${W - P}" stroke="#fff" stroke-opacity="0.28" stroke-width="1"/>`);
  }
  if (hidden) {
    out.push(text(P + 36, y + 24, `${hidden} more not touched, listed below`, { size: 13, opacity: INK.soft }));
    y += 40;
  }
  if (r.unspecified.length) {
    y += 40;
    out.push(text(P, y - 12, 'Changed without a requirement', { size: 13, opacity: INK.soft }));
    out.push(`<path d="M${P} ${y}H${W - P}" stroke="#fff" stroke-width="1.25"/>`);
    r.unspecified.slice(0, 8).forEach((u, i) => {
      const l1 = y + 22;
      out.push(balloon(P + 14, l1 - 5, `U${i + 1}`, { r: 12, dashed: true }));
      out.push(text(P + 36, l1, truncateMiddle(u.file, W - 2 * P - 36 - 80, 13 * 0.62), { size: 13, mono: true, weight: 700 }));
      out.push(text(W - P, l1, `+${u.lines} ${pl(u.lines, 'line')}`, { size: 13, weight: 700, fill: INK.hold, anchor: 'end' }));
      out.push(text(P + 36, l1 + 22, 'Unspecified: no requirement maps to it', { size: 13, opacity: 0.92 }));
      y += rowH;
      out.push(`<path d="M${P} ${y}H${W - P}" stroke="#fff" stroke-opacity="0.28" stroke-width="1"/>`);
    });
  }
  const H = y + 16;
  const frame = `<rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" fill="none" stroke="#fff" stroke-width="1.5"/>`;
  return `<svg class="narrow" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(sheetLabel(r))}">${defs()}${frame}${out.join('')}</svg>`;
}

/** Shared SVG defs (hatch for unspecified rows). */
export function defs() {
  return `<defs><pattern id="sd-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V6" stroke="${INK.hold}" stroke-width="2"/></pattern></defs>`;
}

/**
 * Compact sheet for the share card: balloon, ID, gauge, measured value and result mark.
 * Shows out-of-tolerance first, then accepted, then not inspected; the rest as "+ n more".
 * @param {Report} r
 * @param {{x: number, y: number, w: number, rows: number}} o
 */
export function miniSheet(r, o) {
  const rank = { contradicted: 0, covered: 1, untouched: 2 };
  const sorted = [...r.characteristics].sort((a, b) => rank[a.status] - rank[b.status] || a.n - b.n);
  const room = o.rows - (r.unspecified.length ? 1 : 0);
  const fits = sorted.length <= room;
  const shown = (fits ? sorted : sorted.slice(0, room - 1)).sort((a, b) => a.n - b.n);
  const rowH = 33;
  const out = [];
  const col = { balloon: o.x + 14, id: o.x + 38, gauge: o.x + 136, gaugeW: 150, measured: o.x + 310, result: o.x + o.w - 22 };
  out.push(text(col.id, o.y - 12, 'Requirement', { size: 15, opacity: INK.soft }));
  out.push(text(col.gauge, o.y - 12, 'Deviation', { size: 15, opacity: INK.soft }));
  out.push(text(col.measured, o.y - 12, 'Measured', { size: 15, opacity: INK.soft }));
  out.push(text(o.x + o.w, o.y - 12, 'Result', { size: 15, opacity: INK.soft, anchor: 'end' }));
  out.push(`<path d="M${o.x} ${o.y}H${o.x + o.w}" stroke="#fff" stroke-width="1.5"/>`);
  let y = o.y;
  for (const c of shown) {
    const cy = y + rowH / 2;
    const cols = columns(c);
    const dim = c.status === 'untouched';
    out.push(balloon(col.balloon, cy, String(c.n), { r: 12, size: c.n > 99 ? 9 : 12 }));
    out.push(text(col.id, cy + 6, c.req.id, { size: 16, mono: true, weight: 700, opacity: dim ? INK.soft : 1 }));
    out.push(gauge(c, col.gauge, cy - 11, col.gaugeW, { h: 20 }));
    const v = cols.variable ? cols.measured : c.status === 'untouched' ? 'Not inspected' : 'Present';
    out.push(text(col.measured, cy + 6, truncate(v, col.result - col.measured - 12, 16, 600), { size: 16, weight: cols.variable ? 700 : 400, fill: c.status === 'contradicted' ? INK.hold : '#fff', opacity: dim ? INK.soft : 1 }));
    const icon = c.status === 'covered' ? mark.accept : c.status === 'contradicted' ? mark.reject : mark.none;
    out.push(icon(col.result, cy - 9, 18, c.status === 'contradicted' ? INK.hold : '#fff'));
    y += rowH;
    out.push(`<path d="M${o.x} ${y}H${o.x + o.w}" stroke="#fff" stroke-opacity="0.3" stroke-width="1"/>`);
  }
  const rest = r.characteristics.length - shown.length;
  if (rest > 0) {
    out.push(text(col.id, y + rowH / 2 + 6, `+ ${rest} more ${pl(rest, 'requirement')}`, { size: 16, opacity: INK.soft }));
    y += rowH;
    out.push(`<path d="M${o.x} ${y}H${o.x + o.w}" stroke="#fff" stroke-opacity="0.3" stroke-width="1"/>`);
  }
  if (r.unspecified.length) {
    const cy = y + rowH / 2;
    out.push(mark.unspec(col.balloon - 9, cy - 9, 18, INK.hold));
    out.push(text(col.id, cy + 6, `${r.unspecified.length} ${pl(r.unspecified.length, 'file')} changed with no requirement`, { size: 16, weight: 600, fill: INK.hold }));
    y += rowH;
  }
  if (!r.characteristics.length) out.push(text(o.x + o.w / 2, o.y + 60, 'No requirements found', { size: 18, anchor: 'middle', opacity: INK.soft }));
  return { svg: out.join(''), bottom: y };
}
