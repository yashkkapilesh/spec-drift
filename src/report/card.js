// 1200x630 SVG share card: the inspection sheet in miniature. Fonts embedded; every string escaped and fitted.
import { esc, pl } from '../util.js';
import { fontFaces, SANS } from './fonts.js';
import { finding, pct, deviation } from './finding.js';
import { miniSheet, defs, text, INK } from './sheet.js';
import { fit, textWidth, truncate, wrap } from './text.js';

/** @typedef {import('../inspect.js').Report} Report */

export const CARD = { width: 1200, height: 630, margin: 64 };

/**
 * Fitted text of the left column, exposed for tests.
 * @param {Report} r
 */
export function cardText(r) {
  const colW = 500;
  const metaFull = [`Inspection of ${r.change} against ${r.title}`, `${r.change} against ${r.title}`].find((m) => textWidth(m, 22, 400) <= colW);
  const meta = metaFull ?? truncate(`${r.change} against ${r.title}`, colW, 22, 400);
  const head = fit(finding(r), { maxWidth: colW, max: 60, min: 40, weight: 800, maxLines: 3 });
  const hero = pct(r.summary.fidelity);
  const heroSize = textWidth(hero, 160, 900) > colW * 0.72 ? 120 : 160;
  const heroW = textWidth(hero, heroSize, 900) * 0.97;
  const labelW = Math.max(120, Math.min(200, colW - heroW - 24));
  const label = wrap('spec fidelity', labelW, 24, 600, 2).lines;
  const s = r.summary;
  const sub = truncate(`${s.covered} in tolerance, ${s.contradicted} out, ${s.unspecified} unspecified ${pl(s.unspecified, 'file')}`, colW, 20, 400);
  const bad = r.characteristics.filter((c) => c.status === 'contradicted');
  const why = bad.length === 1 ? deviation(bad[0]) : bad.length ? `${bad.map((c) => c.req.id).join(', ')} are set outside the spec's tolerance.` : r.unspecified.length ? `${r.unspecified.map((u) => u.file.split('/').pop()).join(', ')} ${r.unspecified.length === 1 ? 'has' : 'have'} no requirement behind ${r.unspecified.length === 1 ? 'it' : 'them'}.` : `Every value and behaviour the change touches matches the spec.`;
  const note = wrap(why, colW, 22, 400, 3).lines;
  return { colW, meta, head, hero, heroSize, heroW, label, sub, note };
}

/**
 * The share card.
 * @param {Report} r
 */
export function toSvg(r) {
  const { width: W, height: H, margin: M } = CARD;
  const t = cardText(r);
  const out = [];
  out.push(text(M, M + 22, t.meta, { size: 22, opacity: INK.soft }));
  const lh = Math.round(t.head.size * 1.04);
  let y = M + 44 + Math.round(t.head.size * 0.9);
  for (const line of t.head.lines) {
    out.push(`<text x="${M}" y="${y}" font-size="${t.head.size}" font-weight="800" letter-spacing="${(-0.02 * t.head.size).toFixed(2)}" fill="#fff">${esc(line)}</text>`);
    y += lh;
  }
  y += 10 - lh + Math.round(t.head.size * 0.3) + 22;
  for (const line of t.note) {
    out.push(text(M, y, line, { size: 22, opacity: 0.9 }));
    y += 31;
  }
  const heroBase = 470;
  const heroFill = r.summary.contradicted || r.summary.unspecified ? INK.hold : '#fff';
  out.push(`<text x="${M - 6}" y="${heroBase}" font-size="${t.heroSize}" font-weight="900" letter-spacing="${(-0.03 * t.heroSize).toFixed(1)}" fill="${heroFill}">${esc(t.hero)}</text>`);
  const lx = M + t.heroW + 18;
  t.label.forEach((l, i) => out.push(text(lx, heroBase - 6 - (t.label.length - 1 - i) * 30, l, { size: 24, weight: 600 })));
  out.push(text(M, heroBase + 40, t.sub, { size: 20, opacity: INK.soft }));

  const sheet = miniSheet(r, { x: 640, y: 112, w: 496, rows: 11 });
  out.push(sheet.svg);

  // Footer lockup.
  const fy = H - M + 6;
  let fx = M;
  for (const p of [
    { s: 'spec-drift', w: 700, o: 1 },
    { s: 'Part of the PM tools family', w: 400, o: INK.soft },
    { s: 'github.com/yashkkapilesh/spec-drift', w: 400, o: INK.soft },
  ]) {
    out.push(text(fx, fy, p.s, { size: 20, weight: p.w, opacity: p.o }));
    fx += textWidth(p.s, 20, p.w) + 24;
  }
  const label = `${finding(r)}. Spec fidelity ${pct(r.summary.fidelity)}. ${r.title}.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
<style>${fontFaces({ mono: true })}text{font-family:${SANS}}</style>
${defs()}
<rect width="${W}" height="${H}" fill="${INK.field}"/>
${out.join('\n')}
</svg>
`;
}
