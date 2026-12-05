import { enhanceHtml } from './presentation.js';
// Self-contained, XSS-safe HTML inspection report.
import { esc, pl } from '../util.js';
import { VERSION } from '../version.js';
import { fontFaces, SANS, MONO } from './fonts.js';
import { finding, lede, pct, measured, nominalShort, columns } from './finding.js';
import { wideSheet, narrowSheet, INK } from './sheet.js';
import { inUnitOf } from '../numbers.js';
import { fixFor, evidenceWords, scoreSentence } from './explain.js';

/** @typedef {import('../inspect.js').Report} Report */
/** @typedef {import('../inspect.js').Characteristic} Characteristic */

export const CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:";

/** @param {Characteristic} c @param {string} specPath */
function contradictedItem(c, specPath) {
  const ms = c.measurements.filter((m) => !m.pass);
  const rows = ms
    .map(
      (m) => `<tr><th scope="row">Spec</th><td><span class="num-strong">${esc(nominalShort(m.quantity))}</span> <code class="ref">${esc(specPath)}:${c.req.line}</code></td></tr>
<tr><th scope="row">Code</th><td><span class="num-strong hold">${esc(measured(m))}</span> <code class="ref">${esc(m.file)}:${m.line}</code></td></tr>
${m.previous ? `<tr><th scope="row">Before</th><td>${esc(inUnitOf(m.previous.base, m.quantity))} <span class="soft">(this change moved it out of tolerance)</span></td></tr>` : ''}`,
    )
    .join('');
  const src = ms.map((m) => `<div class="scroll"><pre class="code"><span class="ln">${m.line}</span><span class="add">${esc(m.source)}</span></pre></div>`).join('');
  return `<li class="issue">
<div class="issue-head"><code class="id">${esc(c.req.id)}</code><p class="req">${esc(c.req.text)}</p></div>
<div class="issue-body"><table class="kv">${rows}</table>${src}<p class="fix"><b>Fix:</b> ${esc(fixFor(c))}</p></div>
</li>`;
}

/** @param {import('../inspect.js').Unspecified} u @param {number} i */
function unspecifiedItem(u, i) {
  const chunks = u.chunks
    .map(
      (ch) =>
        `<div class="chunk"><p class="chunk-head"><code>${esc(u.file)}:${ch.start}${ch.end > ch.start ? `–${ch.end}` : ''}</code> <span>${esc(ch.label)}</span></p><div class="scroll"><pre class="code">${ch.excerpt.map((l) => `<span class="add">${esc(l)}</span>`).join('\n')}</pre></div></div>`,
    )
    .join('');
  return `<li class="issue">
<div class="issue-head"><span class="u">U${i + 1}</span><p class="req"><code class="path">${esc(u.file)}</code><span class="soft"> ${u.status === 'added' ? 'new file' : u.status}, ${u.lines} meaningful ${pl(u.lines, 'line')} with no requirement${u.wholeFile ? '' : ' (the rest of the file maps to the spec)'}</span></p></div>
<div class="issue-body">${chunks}<p class="fix"><b>Fix:</b> add a requirement for this behaviour to the spec, or move it to its own PR with its own spec.</p></div>
</li>`;
}

/** @param {Characteristic} c */
function statusCell(c) {
  const cls = c.status === 'covered' ? 'ok' : c.status === 'contradicted' ? 'no' : 'nt';
  const word = c.status === 'covered' ? 'In tolerance' : c.status === 'contradicted' ? 'Out of tolerance' : 'Not touched';
  return `<span class="st ${cls}"><i aria-hidden="true"></i>${word}</span>`;
}

/**
 * The full HTML report.
 * @param {Report} r
 */
function raw_toHtml(r) {
  const s = r.summary;
  const bad = r.characteristics.filter((c) => c.status === 'contradicted');
  const ok = r.characteristics.filter((c) => c.status === 'covered');
  const untouched = r.characteristics.filter((c) => c.status === 'untouched');
  const fig = (/** @type {string|number} */ n, /** @type {string} */ label, cls = '') => `<div class="fig${cls}"><b>${esc(n)}</b><span>${esc(label)}</span></div>`;
  const meta = `Inspection of <b>${esc(r.change)}</b>${r.changeTitle && r.changeTitle !== r.change ? ` (${esc(r.changeTitle)})` : ''} against the <b>${esc(r.title)}</b> spec`;
  const okRows = ok
    .map((c) => {
      const e = c.evidence.find((x) => !x.test) ?? c.evidence[0];
      const tests = c.evidence.filter((x) => x.test);
      const cols = columns(c);
      return `<tr><td class="n">${c.n}</td><td class="id"><code>${esc(c.req.id)}</code></td><td class="req">${esc(c.req.text)}${cols.variable ? `<span class="sub">Measured ${esc(cols.measured)} against ${esc(cols.nominal)}</span>` : ''}</td><td class="ev">${e ? `<code>${esc(e.file)}:${e.line}</code><span class="sub">${esc(evidenceWords(e))}</span>` : ''}</td><td class="wide nowrap">${tests.length ? `<code>${esc(tests[0].file)}:${tests[0].line}</code>` : '<span class="soft">No test</span>'}</td><td class="num">${Math.round(c.confidence * 100)}%</td></tr>`;
    })
    .join('');
  const untouchedRows = untouched
    .map((c) => `<tr><td class="n">${c.n}</td><td class="id"><code>${esc(c.req.id)}</code></td><td class="req">${esc(c.req.text)}${c.claimed ? '<span class="sub warn">The PR description says this is implemented, but no changed code maps to it.</span>' : ''}</td><td>${esc(c.req.section)}</td><td class="num"><code>${c.req.line}</code></td></tr>`)
    .join('');
  const notes = r.llm?.length
    ? `<section class="block" aria-labelledby="h-llm"><h2 id="h-llm">Review notes <span class="n">${r.llm.length}</span></h2><p class="intro">Written by an LLM you configured (opt-in <code>--llm</code>). Unverified. They do not change any status or the score.</p><ul class="notes">${r.llm.map((n) => `<li><code>${esc(n.target)}</code> ${esc(n.note)} <span class="soft">(${esc(n.provider)})</span></li>`).join('')}</ul></section>`
    : '';
  const specNote = r.specChanged
    ? `<p class="callout">The spec itself changed in this change (+${r.specChanged.added} −${r.specChanged.removed} lines in <code>${esc(r.specChanged.file)}</code>). The inspection uses the spec as given.</p>`
    : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${esc(finding(r))}: ${esc(r.title)} (spec-drift)</title>
<style>
${fontFaces()}
:root{--paper:#fff;--ink:#111;--ink2:#555;--rule:#E4E4E4;--field:${INK.field};--hold:${INK.hold};--tint:#F3F8F7;--sans:${SANS};--mono:${MONO};color-scheme:light}
:root[data-theme=dark]{--paper:#121212;--ink:#F2F2F2;--ink2:#ABABAB;--rule:#2C2C2C;--field:${INK.fieldDark};--tint:#1A1F1E;color-scheme:dark}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--paper:#121212;--ink:#F2F2F2;--ink2:#ABABAB;--rule:#2C2C2C;--field:${INK.fieldDark};--tint:#1A1F1E;color-scheme:dark}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font:400 16px/1.55 var(--sans)}
.wrap{width:min(1120px,calc(100% - 2 * max(5vw,16px)));margin-inline:auto}
code,pre{font-family:var(--mono);font-size:13px}
code{overflow-wrap:anywhere}
.band{background:var(--field);color:#fff;padding:48px 0 56px}
.meta{margin:0;font-size:16px;color:rgba(255,255,255,.84)}
.meta b{font-weight:600;color:#fff}
.meta .ct{color:rgba(255,255,255,.84)}
h1{margin:8px 0 16px;font-size:52px;line-height:1.05;font-weight:800;letter-spacing:-.02em;max-width:20ch;text-wrap:balance}
.lede{margin:0;max-width:66ch;font-size:16px;color:rgba(255,255,255,.9);text-wrap:pretty}
.figs{display:flex;flex-wrap:wrap;align-items:flex-end;margin:40px 0 48px}
.fig{display:flex;flex-direction:column;padding:0 32px;border-left:1px solid rgba(255,255,255,.4);min-width:0}
.fig:first-child{padding-left:0;border-left:0}
.fig b{font-size:48px;line-height:1;font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.fig.hero b{font-size:120px;font-weight:900;letter-spacing:-.01em;line-height:.84;font-variant-numeric:normal}
.fig.hold b{color:var(--hold)}
.fig span{margin-top:10px;font-size:16px;color:rgba(255,255,255,.84)}
.fig.hero span{color:#fff;font-weight:600}
.sheet{margin:0}
.sheet svg{display:block;width:100%;height:auto;font-family:var(--sans);overflow:visible}
.sheet .narrow{display:none;max-width:560px}
main{padding:16px 0 16px}
.block{margin:56px 0 0;min-width:0}
h2{margin:0 0 8px;font-size:24px;line-height:1.2;font-weight:700;letter-spacing:-.01em}
h2 .n{color:var(--ink2);font-weight:400}
.intro{margin:0 0 24px;max-width:70ch;color:var(--ink2)}
.callout{margin:40px 0 0;padding:16px 20px;background:var(--tint);border:1px solid var(--rule);max-width:80ch}
.issues{list-style:none;margin:0;padding:0}
.issue{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:8px 40px;padding:24px 0;border-top:1px solid var(--ink)}
.issue-head{display:flex;gap:16px;align-items:baseline;min-width:0}
.issue-head .id,.u{font-weight:700;font-size:15px;flex:none;font-family:var(--mono)}
.u{font-size:13px}
.req{margin:0;max-width:60ch;min-width:0}
.issue .req{font-size:18px;line-height:1.4;font-weight:600}
.issue .req .soft{font-size:16px;font-weight:400}
.path{font-size:15px;font-weight:700}
.issue-body{min-width:0}
.kv{border-collapse:collapse;margin:0 0 12px}
.kv th{text-align:left;font-weight:400;color:var(--ink2);padding:4px 24px 4px 0;vertical-align:baseline;font-size:15px}
.kv td{padding:4px 0;vertical-align:baseline}
.num-strong{font-size:22px;font-weight:800;font-variant-numeric:tabular-nums;margin-right:12px;letter-spacing:-.01em}
.num-strong.hold{box-shadow:inset 0 -.32em 0 var(--hold)}
:root[data-theme=dark] .num-strong.hold{box-shadow:none;color:var(--hold)}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]) .num-strong.hold{box-shadow:none;color:var(--hold)}}
.ref{color:var(--ink2)}
.soft{color:var(--ink2)}
.scroll{overflow-x:auto;min-width:0}
pre.code{margin:8px 0 12px;padding:12px 16px;background:var(--tint);border:1px solid var(--rule);line-height:1.6;white-space:pre}
pre.code .ln{color:var(--ink2);margin-right:16px;user-select:none}
.chunk{margin:0 0 8px}
.chunk-head{margin:0;font-size:13px;color:var(--ink2)}
.chunk-head code{color:var(--ink);font-weight:700}
.fix{margin:8px 0 0;max-width:62ch}
.fix b{font-weight:700}
table.data{width:100%;border-collapse:collapse}
.data th,.data td{text-align:left;vertical-align:top;padding:12px 16px 12px 0;border-bottom:1px solid var(--rule)}
.data thead th{font-size:13px;font-weight:600;color:var(--ink2);border-bottom:1px solid var(--ink);white-space:nowrap}
.data td.n{color:var(--ink2);font-variant-numeric:tabular-nums;width:2.5em}
.data td.id{white-space:nowrap}
.data td.id code{font-weight:700}
.data .num{text-align:right;padding-right:0;font-variant-numeric:tabular-nums;white-space:nowrap}
.data .req{min-width:16em;max-width:52ch}
.data .ev{min-width:12em}
.data .nowrap code{white-space:nowrap}
.sub{display:block;margin-top:4px;font-size:13px;color:var(--ink2)}
.sub.warn{color:var(--ink);font-weight:600}
.st{display:inline-flex;align-items:center;gap:8px;white-space:nowrap}
.st i{width:12px;height:12px;flex:none;background:var(--field)}
.st.no i{background:var(--hold);outline:1px solid var(--ink)}
.st.nt i{background:none;outline:1px dashed var(--ink2)}
.formula{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px 16px;margin:0 0 16px;font-size:18px}
.formula b{font-size:32px;font-weight:800;font-variant-numeric:tabular-nums;letter-spacing:-.01em}
.rules{margin:0;padding:0;list-style:none;max-width:76ch}
.rules li{padding:10px 0;border-top:1px solid var(--rule)}
.rules li b{font-weight:600}
.notes{margin:0;padding:0;list-style:none}
.notes li{padding:12px 0;border-top:1px solid var(--rule);max-width:80ch}
.empty{margin:0;padding:16px 0;border-top:1px solid var(--ink)}
footer{margin:64px auto 0;padding:24px 0 48px;border-top:1px solid var(--rule);font-size:13px;color:var(--ink2)}
.lockup{display:flex;flex-wrap:wrap;gap:4px 16px;margin:0 0 8px}
.lockup b{color:var(--ink);font-weight:700}
footer p{margin:0;max-width:80ch}
@media (max-width:960px){
.sheet .wide{display:none}.sheet .narrow{display:block}
.figs{display:grid;grid-template-columns:repeat(2,minmax(0,max-content));gap:24px 0;margin:32px 0 40px}
.fig{padding:0 32px 0 24px}.fig:nth-child(2n){padding-left:0;border-left:0}
.fig.hero{grid-column:1/-1;padding:0}
.issue{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:640px){
h1{font-size:40px}
.band{padding:32px 0 40px}
.fig b{font-size:40px}.fig.hero b{font-size:96px}
.issue .req{font-size:17px}
.data.stack thead{display:none}
.data.stack tr{display:grid;grid-template-columns:auto 1fr auto;gap:4px 12px;padding:12px 0;border-bottom:1px solid var(--rule)}
.data.stack td{border:0;padding:0;min-width:0;max-width:none}
.data.stack td.req,.data.stack td.ev,.data.stack td.wide{grid-column:1/-1}
}
@media print{.band{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style>
</head>
<body>
<header class="band">
<div class="wrap">
<p class="meta">${meta}</p>
<h1>${esc(finding(r))}</h1>
<p class="lede">${esc(lede(r))}</p>
<div class="figs">
${fig(pct(s.fidelity), 'spec fidelity', ' hero')}${fig(s.covered, 'in tolerance')}${fig(s.contradicted, 'out of tolerance', s.contradicted ? ' hold' : '')}${fig(s.unspecified, `${pl(s.unspecified, 'file')} unspecified`, s.unspecified ? ' hold' : '')}${fig(s.untouched, 'not touched')}
</div>
<figure class="sheet">
${wideSheet(r)}
${narrowSheet(r)}
</figure>
</div>
</header>
<main class="wrap">
${specNote}
<section class="block" aria-labelledby="h-bad">
<h2 id="h-bad">Out of tolerance <span class="n">${bad.length}</span></h2>
${bad.length ? `<p class="intro">The code sets a value the spec does not allow. Either the code is wrong, or a decision was made and the spec was not updated. Both are worth a conversation before merge.</p><ol class="issues">${bad.map((c) => contradictedItem(c, r.specPath)).join('')}</ol>` : '<p class="empty">None. Every value the change sets is inside the spec\'s tolerance.</p>'}
</section>
<section class="block" aria-labelledby="h-un">
<h2 id="h-un">Changed but not in the spec <span class="n">${r.unspecified.length}</span></h2>
${r.unspecified.length ? `<p class="intro">These changes add or alter behaviour that no requirement describes. Tests, lock files, docs and the spec itself are not counted.</p><ol class="issues">${r.unspecified.map(unspecifiedItem).join('')}</ol>` : '<p class="empty">None. Every meaningful change maps to a requirement.</p>'}
</section>
<section class="block" aria-labelledby="h-ok">
<h2 id="h-ok">In tolerance <span class="n">${ok.length}</span></h2>
${ok.length ? `<p class="intro">Requirements this change implements, with the strongest piece of evidence and the test that covers it, if any. Confidence is the mapping score; ${Math.round(r.options.threshold * 100)}% or more counts as covered.</p><div class="scroll"><table class="data stack"><thead><tr><th scope="col">No.</th><th scope="col">ID</th><th scope="col">Requirement</th><th scope="col">Evidence</th><th scope="col">Test</th><th scope="col" class="num">Confidence</th></tr></thead><tbody>${okRows}</tbody></table></div>` : '<p class="empty">None of the requirements map to this change.</p>'}
</section>
<section class="block" aria-labelledby="h-nt">
<h2 id="h-nt">Specified but not touched <span class="n">${untouched.length}</span></h2>
${untouched.length ? `<p class="intro">${r.options.expectAll ? 'Run with --expect-all, so these count against fidelity: this change was expected to implement the whole spec.' : 'Not counted against fidelity: a PR often implements part of a spec. Use --expect-all when a change should implement all of it.'}</p><div class="scroll"><table class="data stack"><thead><tr><th scope="col">No.</th><th scope="col">ID</th><th scope="col">Requirement</th><th scope="col">Section</th><th scope="col" class="num">Spec line</th></tr></thead><tbody>${untouchedRows}</tbody></table></div>` : '<p class="empty">None. The change touches every requirement in the spec.</p>'}
</section>
${notes}
<section class="block" aria-labelledby="h-how">
<h2 id="h-how">How this was measured</h2>
<p class="formula">${esc(scoreSentence(r))}</p>
<ul class="rules">
<li><b>Variable characteristics.</b> A requirement with a number (14 days, at most 50 invites, within 300 ms) is checked against numeric constants in the added code whose names share its meaning (<code>INVITE_TTL_DAYS = 7</code>). Units are converted; "at most" and "at least" set the tolerance band.</li>
<li><b>Attributes.</b> Other requirements are go / no-go: a chunk of changed code maps to a requirement when the evidence is strong enough: its ID, a code name, route or quoted UI text it mentions, shared terms weighted by rarity, the declared function name, test names and the file path.</li>
<li><b>Deterministic.</b> The same spec and diff always give the same result. ${s.chunks} ${pl(s.chunks, 'chunk')} of changed code in ${s.files} ${pl(s.files, 'file')} were inspected${s.ignoredFiles ? `; ${s.ignoredFiles} ${pl(s.ignoredFiles, 'file was', 'files were')} ignored (lock files, docs, generated code or the spec)` : ''}.</li>
</ul>
</section>
</main>
<footer class="wrap">
<p class="lockup"><b>spec-drift</b><span>Part of the PM tools family</span><span>github.com/yashkkapilesh/spec-drift</span></p>
<p>Generated locally by spec-drift ${esc(VERSION)} from <code>${esc(r.specPath)}</code> (spec found: ${esc(r.specFound)}) and ${esc(r.change)}. No code or spec text left this machine${r.llm?.length ? ', except the excerpts sent for the opt-in review notes' : ''}.</p>
</footer>
</body>
</html>
`;
}


export function toHtml(...args) { return enhanceHtml(raw_toHtml(...args)); }
