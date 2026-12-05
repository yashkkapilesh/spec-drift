// Report renderers: terminal, markdown (PR comment), json, html, sarif, svg share card, badge.
import { cell, pl, safeMd } from '../util.js';
import { VERSION } from '../version.js';
import { COMMENT_MARKER } from '../github.js';
import { inUnitOf } from '../numbers.js';
import { finding, lede, pct, columns, measured, nominalShort } from './finding.js';
import { fixFor, evidenceWords, scoreSentence } from './explain.js';

export { toTerminal } from './terminal.js';
export { toHtml, CSP } from './html.js';
export { toSvg, cardText } from './card.js';

/** @typedef {import('../inspect.js').Report} Report */

/**
 * Machine-readable report.
 * @param {Report} r
 */
export function toJson(r) {
  return {
    tool: 'spec-drift',
    version: VERSION,
    spec: r.specPath,
    specFound: r.specFound,
    change: r.change,
    changeTitle: r.changeTitle,
    title: r.title,
    finding: finding(r),
    summary: r.summary,
    options: r.options,
    requirements: r.characteristics.map((c) => ({
      n: c.n,
      id: c.req.id,
      line: c.req.line,
      section: c.req.section,
      kind: c.req.kind,
      text: c.req.text,
      status: c.status,
      confidence: c.confidence,
      tested: c.tested,
      claimed: c.claimed,
      nominal: c.req.quantities.map((q) => ({ value: q.value, unit: q.unit, op: q.op, dimension: q.dim })),
      measurements: c.measurements.map((m) => ({ constant: m.constant, expr: m.expr, value: measured(m), nominal: nominalShort(m.quantity), pass: m.pass, file: m.file, line: m.line, previous: m.previous ? inUnitOf(m.previous.base, m.quantity) : null })),
      evidence: c.evidence.map((e) => ({ file: e.file, line: e.line, label: e.label, test: e.test, score: e.score, signals: e.signals })),
    })),
    unspecified: r.unspecified,
    specChanged: r.specChanged,
    claimedMissing: r.claimedMissing,
    llm: r.llm ?? [],
  };
}

/**
 * Markdown report, written to read well as a PR comment.
 * @param {Report} r
 * @param {{comment?: boolean}} [o]  comment: add the hidden marker used to update one comment in place
 */
export function toMarkdown(r, o = {}) {
  const s = r.summary;
  const out = [];
  if (o.comment) out.push(COMMENT_MARKER);
  out.push(`### spec-drift: ${safeMd(finding(r))}`, '');
  out.push(`**Spec fidelity ${pct(s.fidelity)}** for ${safeMd(r.change)} against \`${safeMd(r.specPath)}\`. ${safeMd(lede(r))}`, '');
  out.push('| Spec fidelity | In tolerance | Out of tolerance | Unspecified files | Not touched |', '| ---: | ---: | ---: | ---: | ---: |');
  out.push(`| **${pct(s.fidelity)}** | ${s.covered} | ${s.contradicted} | ${s.unspecified} | ${s.untouched} |`, '');
  const bad = r.characteristics.filter((c) => c.status === 'contradicted');
  if (bad.length) {
    out.push(`#### Out of tolerance (${bad.length})`, '');
    for (const c of bad) {
      out.push(`- **${cell(c.req.id)}**: ${safeMd(c.req.text)}`);
      for (const m of c.measurements.filter((x) => !x.pass)) {
        out.push(`  - Spec: **${safeMd(nominalShort(m.quantity))}** (\`${safeMd(r.specPath)}:${c.req.line}\`). Code: **${safeMd(measured(m))}** (\`${safeMd(m.file)}:${m.line}\`, \`${safeMd(m.source)}\`)${m.previous ? `, was ${safeMd(inUnitOf(m.previous.base, m.quantity))} before this change` : ''}.`);
      }
      out.push(`  - Fix: ${safeMd(fixFor(c))}`);
    }
    out.push('');
  }
  if (r.unspecified.length) {
    out.push(`#### Changed but not in the spec (${r.unspecified.length})`, '');
    for (const u of r.unspecified) {
      const where = u.chunks.map((ch) => `\`${safeMd(ch.label)}\` (L${ch.start}${ch.end > ch.start ? `-${ch.end}` : ''})`).join(', ');
      out.push(`- \`${safeMd(u.file)}\`: ${u.status === 'added' ? 'new file, ' : ''}${u.lines} ${pl(u.lines, 'line')} with no requirement: ${where}. Add it to the spec or split it into its own PR.`);
    }
    out.push('');
  }
  const untouched = r.characteristics.filter((c) => c.status === 'untouched');
  if (untouched.length) {
    out.push(`#### Specified but not touched (${untouched.length})`, '');
    out.push(r.options.expectAll ? '_Counted against fidelity (`--expect-all`)._' : '_Not counted against fidelity. A PR often implements part of a spec._', '');
    for (const c of untouched) out.push(`- **${cell(c.req.id)}** (line ${c.req.line}): ${safeMd(c.req.text)}${c.claimed ? ' **The PR description says this is done, but no changed code maps to it.**' : ''}`);
    out.push('');
  }
  const ok = r.characteristics.filter((c) => c.status === 'covered');
  if (ok.length) {
    out.push('<details><summary>In tolerance (' + ok.length + ')</summary>', '', '| ID | Requirement | Evidence | Test | Confidence |', '| --- | --- | --- | --- | ---: |');
    for (const c of ok) {
      const e = c.evidence.find((x) => !x.test) ?? c.evidence[0];
      const t = c.evidence.find((x) => x.test);
      const cols = columns(c);
      out.push(`| ${cell(c.req.id)} | ${cell(c.req.text)}${cols.variable ? ` (measured ${cell(cols.measured)}, nominal ${cell(cols.nominal)})` : ''} | ${e ? `\`${cell(e.file)}:${e.line}\` ${cell(evidenceWords(e))}` : ''} | ${t ? `\`${cell(t.file)}:${t.line}\`` : 'none'} | ${Math.round(c.confidence * 100)}% |`);
    }
    out.push('', '</details>', '');
  }
  if (r.llm?.length) {
    out.push('<details><summary>Review notes (LLM, unverified)</summary>', '', '_Optional `--llm` notes. They never change a status or the score._', '');
    for (const n of r.llm) out.push(`- \`${safeMd(n.target)}\`: ${safeMd(n.note)}`);
    out.push('', '</details>', '');
  }
  out.push(`<sub>${safeMd(scoreSentence(r))}. Deterministic, generated locally by [spec-drift](https://github.com/yashkkapilesh/spec-drift) ${VERSION}.</sub>`, '');
  return out.join('\n');
}

/**
 * SARIF 2.1.0 for GitHub code scanning.
 * Out of tolerance = error at the code line; unspecified = warning at the file; untouched = note at the spec line.
 * @param {Report} r
 */
export function toSarif(r) {
  const rules = [
    { id: 'out-of-tolerance', name: 'Out of tolerance', shortDescription: { text: 'The code sets a value the spec does not allow' }, defaultConfiguration: { level: 'error' } },
    { id: 'unspecified-change', name: 'Changed but not in the spec', shortDescription: { text: 'Changed code that no requirement describes' }, defaultConfiguration: { level: 'warning' } },
    { id: 'untouched-requirement', name: 'Specified but not touched', shortDescription: { text: 'A requirement the change does not touch' }, defaultConfiguration: { level: 'note' } },
  ];
  const loc = (/** @type {string} */ uri, /** @type {number} */ line) => [{ physicalLocation: { artifactLocation: { uri: uri.replace(/\\/g, '/') }, region: { startLine: Math.max(1, line) } } }];
  /** @type {any[]} */ const results = [];
  for (const c of r.characteristics) {
    if (c.status === 'contradicted') {
      for (const m of c.measurements.filter((x) => !x.pass)) results.push({ ruleId: 'out-of-tolerance', level: 'error', message: { text: `${c.req.id}: spec says ${nominalShort(m.quantity)}, code sets ${measured(m)} (${m.constant}). ${fixFor(c)}` }, locations: loc(m.file, m.line) });
    } else if (c.status === 'untouched') results.push({ ruleId: 'untouched-requirement', level: 'note', message: { text: `${c.req.id} is not touched by this change: ${c.req.text}` }, locations: loc(r.specPath, c.req.line) });
  }
  for (const u of r.unspecified) results.push({ ruleId: 'unspecified-change', level: 'warning', message: { text: `${u.lines} changed ${pl(u.lines, 'line')} with no requirement in ${r.specPath}. Add it to the spec or split it into its own PR.` }, locations: loc(u.file, u.chunks[0]?.start ?? 1) });
  return { $schema: 'https://json.schemastore.org/sarif-2.1.0.json', version: '2.1.0', runs: [{ tool: { driver: { name: 'spec-drift', version: VERSION, informationUri: 'https://github.com/yashkkapilesh/spec-drift', rules } }, results }] };
}

/**
 * shields.io static badge URL and Markdown snippet.
 * @param {Report} r
 */
export function badge(r) {
  const f = r.summary.fidelity;
  const color = f === null ? 'lightgrey' : r.summary.contradicted ? 'red' : f >= 90 ? 'brightgreen' : f >= 75 ? 'yellow' : 'orange';
  const enc = (/** @type {string} */ t) => encodeURIComponent(t.replace(/-/g, '--').replace(/_/g, '__'));
  const url = `https://img.shields.io/badge/${enc('spec fidelity')}-${enc(pct(f))}-${color}`;
  return { url, markdown: `![spec fidelity](${url})` };
}
