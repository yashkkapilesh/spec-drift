import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toHtml, toSvg, toMarkdown, toJson, toSarif, toTerminal, badge, cardText, CSP } from '../src/report/index.js';
import { finding } from '../src/report/finding.js';
import { textWidth } from '../src/report/text.js';
import { inspect } from '../src/inspect.js';
import { COMMENT_MARKER } from '../src/github.js';
import { teamInvites, addFile } from './helpers.js';

const evil = () =>
  inspect({
    spec: '# <script>alert(1)</script>\n\n## Requirements\n- **X-1**: Users must see "<img src=x onerror=alert(1)>" within 5 seconds @octocat.\n',
    specPath: 'specs/<b>.md',
    diff: addFile('src/<svg onload=x>.ts', ['export const SEE_TIMEOUT_SECONDS = 9;', 'doIt("<img src=x onerror=alert(1)>");']),
    change: '<i>PR</i>',
  });

test('HTML escapes every spec- and code-derived string and sets a strict CSP', () => {
  const html = toHtml(evil());
  assert.ok(!/<script>alert/.test(html));
  assert.ok(!/<img src=x/.test(html));
  assert.ok(!/<svg onload/.test(html));
  assert.ok(html.includes(`content="${CSP}"`));
  assert.ok(!/<script/i.test(html), 'the report needs no JavaScript');
  assert.ok(!/https?:\/\/(?!github\.com\/yashkkapilesh)/.test(html.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '')), 'no external resources');
});

test('SVG card is 1200x630, escaped, with embedded fonts only', () => {
  const svg = toSvg(evil());
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1200" height="630" viewBox="0 0 1200 630"/);
  assert.ok(!/<script|<img|onload=/.test(svg));
  assert.ok(svg.includes('data:font/woff2;base64,'));
  assert.ok(!/href="http/.test(svg));
});

test('card headline and hero fit the left column', () => {
  const t = cardText(teamInvites());
  assert.ok(t.head.lines.length <= 3);
  for (const l of t.head.lines) assert.ok(textWidth(l, t.head.size, 800) <= t.colW, l);
  for (const l of t.note) assert.ok(textWidth(l, 22) <= t.colW, l);
  assert.ok(t.heroW + 18 + 150 <= 560);
});

test('a very long finding is shrunk and truncated, never overflowing', () => {
  const r = teamInvites();
  r.characteristics[2].req.id = 'A-REALLY-LONG-REQUIREMENT-IDENTIFIER-THAT-GOES-ON-AND-ON-1';
  const t = cardText(r);
  for (const l of t.head.lines) assert.ok(textWidth(l, t.head.size, 800) <= t.colW);
});

test('finding sentences cover each outcome', () => {
  assert.equal(finding(teamInvites()), 'INV-3 is out of tolerance');
  const clean = inspect({ spec: '## Requirements\n- Exports must include a header row.\n', specPath: 's.md', diff: addFile('src/export.ts', ['export function exportRows() {', '  return [headerRow(), ...rows];', '}']) });
  assert.match(finding(clean), /^Built as specified|files? changes?/);
  const none = inspect({ spec: '## Requirements\n- Exports must include a header row.\n', specPath: 's.md', diff: '' });
  assert.equal(finding(none), 'This change touches none of the 1 requirement');
});

test('Markdown PR comment neutralises HTML and mentions and carries the update marker', () => {
  const md = toMarkdown(evil(), { comment: true });
  assert.ok(md.startsWith(COMMENT_MARKER));
  assert.ok(!md.includes('<img'));
  assert.ok(!/@octocat/.test(md));
  assert.match(toMarkdown(teamInvites()), /\*\*Spec fidelity 77%\*\*/);
});

test('SARIF: error at the code line, warnings for unspecified files, notes for untouched', () => {
  const sarif = toSarif(teamInvites());
  const res = sarif.runs[0].results;
  const err = res.find((x) => x.level === 'error');
  assert.equal(err.locations[0].physicalLocation.artifactLocation.uri, 'src/invites/config.ts');
  assert.equal(err.locations[0].physicalLocation.region.startLine, 2);
  assert.equal(res.filter((x) => x.ruleId === 'unspecified-change').length, 2);
  assert.equal(res.filter((x) => x.level === 'note').length, 5);
});

test('JSON report has the summary, statuses and measurements', () => {
  const j = toJson(teamInvites());
  assert.equal(j.summary.fidelity, 77);
  const inv3 = j.requirements.find((x) => x.id === 'INV-3');
  assert.deepEqual(inv3?.measurements[0], { constant: 'INVITE_TTL_DAYS', expr: '7', value: '7 days', nominal: '14 days', pass: false, file: 'src/invites/config.ts', line: 2, previous: '14 days' });
});

test('terminal output fits 80 columns and has no ANSI codes without colour', () => {
  const out = toTerminal(teamInvites(), { color: false });
  for (const l of out.split('\n')) assert.ok([...l].length <= 80, `${[...l].length}: ${l}`);
  assert.ok(!out.includes('\x1b['));
  assert.ok(toTerminal(teamInvites(), { color: true }).includes('\x1b['));
});

test('badge colour follows the result', () => {
  const b = badge(teamInvites());
  assert.match(b.url, /^https:\/\/img\.shields\.io\/badge\/spec%20fidelity-77%25-red$/);
});
