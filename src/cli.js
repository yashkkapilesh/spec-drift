// Command-line interface. Zero dependencies; hand-rolled argument parsing.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspect, DEFAULT_THRESHOLD } from './inspect.js';
import { parseDiff } from './diff.js';
import { parseSpec } from './spec.js';
import { findSpec } from './discover.js';
import { loadConfig, globToRegExp } from './config.js';
import { readRange } from './git.js';
import { fetchPullRequest, parsePrRef, prFromEvent, upsertComment } from './github.js';
import { llmReview, payloads, detectProvider } from './llm.js';
import { toTerminal, toMarkdown, toJson, toHtml, toSarif, toSvg, badge } from './report/index.js';
import { finding } from './report/finding.js';
import { MAX_DIFF_BYTES, MAX_SPEC_BYTES } from './util.js';
import { VERSION } from './version.js';

const HERE = dirname(fileURLToPath(import.meta.url));
export const DEMO_DIR = resolve(HERE, '..', 'examples', 'team-invites');

const HELP = `spec-drift ${VERSION}: did we build what we specified?
Inspects a change (a PR, a commit range or a diff file) against its spec and reports
what is covered, out of tolerance, changed without a requirement, and not touched.

Usage:
  spec-drift check [--spec FILE] (--diff FILE | --range A..B | --github owner/repo#N)
  spec-drift reqs <spec>        list the requirements spec-drift extracts from a spec
  spec-drift demo [--out DIR]   keyless demo on the bundled example PR

Inputs:
  --spec FILE         the spec / PRD (Markdown or Gherkin). If omitted, spec-drift looks for
                      a "Spec: path" trailer in commits, a link or path in the PR description,
                      the "spec" config key, or a single spec file changed in the diff
  --diff FILE         unified diff (git diff / GitHub .diff), "-" for stdin
  --range A..B        read the diff and commit messages from local git
  --github REF        fetch a PR from the GitHub API (owner/repo#123; token: GITHUB_TOKEN)
  --pr FILE           PR title and description (Markdown), or a GitHub event JSON
  --commits FILE      commit messages (for Spec: trailers)
  --root DIR          resolve spec paths found in the PR against DIR (default: .)
  --label TEXT        name of the change in reports (default: PR #N, the range or file name)

Output:
  --format F          terminal (default) | md | json | html | sarif
  -o, --output FILE   write the report to FILE instead of stdout
  --out DIR           write report.html, report.md, report.json, report.sarif and card.svg
  --card FILE         write the 1200x630 SVG share card
  --badge             print a shields.io badge snippet
  --comment           post or update the report as a PR comment (GitHub Actions; GITHUB_TOKEN)
  --verbose           list every unspecified chunk

Gates (exit 1 when they fail):
  --fail-under PCT    spec fidelity below PCT
  --max-contradictions N   more than N requirements out of tolerance
  --max-unspecified N      more than N files changed without a requirement

Scoring:
  --expect-all        count untouched requirements against fidelity
  --threshold X       mapping score that counts as covered, 0..1 (default ${DEFAULT_THRESHOLD})
  --llm               opt-in: one LLM review note per finding (BYOK; never changes the score)
  --dry-run           with --llm: print exactly what would be sent, send nothing

Common:
  --config FILE       config file (default: ./.spec-drift.json if present)
  --no-color          disable colours (also NO_COLOR=1)
  -h, --help          show help        -v, --version    show version

Exit codes: 0 ok, 1 gate failed, 2 usage or input error.`;

export class UsageError extends Error {}

const BOOL = new Set(['badge', 'comment', 'verbose', 'expect-all', 'llm', 'dry-run', 'no-color', 'help', 'version']);
const ALIASES = /** @type {Record<string,string>} */ ({ o: 'output', h: 'help', v: 'version', f: 'format' });

/**
 * @typedef {{_: string[], flags: Record<string, string|boolean>}} Args
 */

/**
 * @param {string[]} argv
 * @returns {Args}
 */
export function parseArgs(argv) {
  /** @type {Args} */ const a = { _: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    if (x === '--') {
      a._.push(...argv.slice(i + 1));
      break;
    }
    const m = /^--?([a-zA-Z][\w-]*)(?:=(.*))?$/.exec(x);
    if (m) {
      const key = ALIASES[m[1]] ?? m[1];
      if (m[2] !== undefined) a.flags[key] = m[2];
      else if (BOOL.has(key)) a.flags[key] = true;
      else {
        const v = argv[i + 1];
        if (v === undefined || (v.startsWith('-') && v !== '-')) throw new UsageError(`Missing value for --${key}`);
        a.flags[key] = v;
        i++;
      }
    } else a._.push(x);
  }
  return a;
}

/** @param {Args} a @param {string} k */
const str = (a, k) => (typeof a.flags[k] === 'string' ? /** @type {string} */ (a.flags[k]) : undefined);

/** @param {string|undefined} v @param {string} name @param {number} [max] */
function num(v, name, max = Infinity) {
  if (v === undefined) return undefined;
  if (!/^\d+(\.\d+)?$/.test(v) || Number(v) > max) throw new UsageError(`--${name} must be a number${Number.isFinite(max) ? ` between 0 and ${max}` : ''}`);
  return Number(v);
}

/**
 * Read an input file with a size cap. "-" reads stdin.
 * @param {string} file @param {number} max @param {string} what
 */
export function readInput(file, max, what) {
  if (file === '-') {
    const buf = readFileSync(0);
    if (buf.length > max) throw new UsageError(`${what} from stdin is larger than ${Math.round(max / 1048576)} MB`);
    return buf.toString('utf8');
  }
  if (!existsSync(file)) throw new UsageError(`${what} not found: ${file}`);
  const st = statSync(file);
  if (!st.isFile()) throw new UsageError(`${what} is not a file: ${file}`);
  if (st.size > max) throw new UsageError(`${what} is larger than ${Math.round(max / 1048576)} MB: ${file}`);
  return readFileSync(file, 'utf8');
}

/**
 * PR text from --pr: Markdown, or a GitHub event JSON / API PR JSON.
 * @param {string} raw
 */
export function prText(raw) {
  const t = raw.trim();
  if (t.startsWith('{')) {
    try {
      const j = JSON.parse(t);
      const pr = j.pull_request ?? j;
      return { title: String(pr.title ?? ''), body: String(pr.body ?? ''), number: Number(pr.number) || null };
    } catch {
      /* not JSON: treat as Markdown */
    }
  }
  const h = /^#{1,3}\s+(.+)$/m.exec(t);
  return { title: h ? h[1].trim() : '', body: t, number: null };
}

/**
 * @typedef {object} IO
 * @property {(s: string) => void} out
 * @property {(s: string) => void} err
 * @property {Record<string, string|undefined>} env
 * @property {string} cwd
 * @property {typeof fetch} [fetchImpl]
 * @property {boolean} [isTTY]
 */

/** @returns {IO} */
function defaultIO() {
  return { out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s), env: process.env, cwd: process.cwd(), isTTY: !!process.stdout.isTTY };
}

/**
 * Gather inputs and run the inspection.
 * @param {Args} a
 * @param {IO} io
 */
export async function runCheck(a, io) {
  const cfg = loadConfig(str(a, 'config'), io.cwd);
  const root = resolve(io.cwd, str(a, 'root') ?? '.');
  let diff = '';
  let commits = str(a, 'commits') ? readInput(resolve(io.cwd, /** @type {string} */ (str(a, 'commits'))), MAX_SPEC_BYTES, 'Commits file') : '';
  let pr = { title: '', body: '', number: /** @type {number|null} */ (null) };
  let label = '';
  /** @type {{repo: string, number: number}|null} */ let prRef = null;
  const sources = ['diff', 'range', 'github'].filter((k) => str(a, k));
  if (sources.length > 1) throw new UsageError('Use only one of --diff, --range and --github');
  if (str(a, 'github')) {
    prRef = parsePrRef(/** @type {string} */ (str(a, 'github')));
    const got = await fetchPullRequest({ ...prRef, token: io.env.GITHUB_TOKEN, fetchImpl: io.fetchImpl, env: io.env });
    diff = got.diff;
    commits = commits || got.commits;
    pr = { title: got.title, body: got.body, number: got.number };
    label = `PR #${got.number}`;
  } else if (str(a, 'range')) {
    const rr = readRange(/** @type {string} */ (str(a, 'range')), root);
    diff = rr.diff;
    commits = commits || rr.commits;
    label = /** @type {string} */ (str(a, 'range'));
  } else if (str(a, 'diff')) {
    const f = /** @type {string} */ (str(a, 'diff'));
    diff = readInput(f === '-' ? '-' : resolve(io.cwd, f), MAX_DIFF_BYTES, 'Diff');
    label = f === '-' ? 'diff from stdin' : basename(f);
  } else throw new UsageError('Nothing to inspect: give --diff FILE, --range A..B or --github owner/repo#N');
  if (str(a, 'pr')) pr = prText(readInput(resolve(io.cwd, /** @type {string} */ (str(a, 'pr'))), MAX_SPEC_BYTES, 'PR description'));
  else if (!prRef) {
    const ev = prFromEvent(io.env);
    if (ev) {
      pr = { title: ev.title, body: ev.body, number: ev.number };
      prRef = { repo: ev.repo, number: ev.number };
    }
  }
  if (pr.number && !str(a, 'github')) label = `PR #${pr.number}`;
  if (str(a, 'label')) label = /** @type {string} */ (str(a, 'label'));

  // Locate the spec.
  let specPath = str(a, 'spec');
  let specFound = 'given with --spec';
  if (!specPath) {
    const changed = parseDiff(diff).map((f) => f.path);
    const exists = (/** @type {string} */ p) => {
      const full = resolve(root, p);
      return (full === root || full.startsWith(root + '/') || full.startsWith(root + '\\')) && existsSync(full) && statSync(full).isFile();
    };
    const found = findSpec({ prBody: `${pr.title}\n${pr.body}`, commits, changedFiles: changed, exists });
    if (found) {
      specPath = found.path;
      specFound = found.how;
    } else if (cfg.spec) {
      specPath = cfg.spec;
      specFound = 'spec in .spec-drift.json';
    }
  }
  if (!specPath) throw new UsageError('No spec found. Pass --spec FILE, add "Spec: path/to/spec.md" to the PR description or a commit, or set "spec" in .spec-drift.json');
  const spec = readInput(resolve(root, specPath), MAX_SPEC_BYTES, 'Spec');
  const threshold = num(str(a, 'threshold'), 'threshold', 1) ?? cfg.threshold;
  const report = inspect({
    spec,
    specPath,
    specFound,
    diff,
    prBody: `${pr.title}\n${pr.body}`,
    change: label,
    changeTitle: pr.title,
    threshold,
    expectAll: !!a.flags['expect-all'] || !!cfg.expectAll,
    ignore: (cfg.ignore ?? []).map(globToRegExp),
  });
  return { report, prRef };
}

/**
 * Write every artifact into a directory.
 * @param {import('./inspect.js').Report} report @param {string} dir
 */
function writeAll(report, dir) {
  mkdirSync(dir, { recursive: true });
  const files = {
    'report.html': toHtml(report),
    'report.md': toMarkdown(report),
    'report.json': JSON.stringify(toJson(report), null, 2) + '\n',
    'report.sarif': JSON.stringify(toSarif(report), null, 2) + '\n',
    'card.svg': toSvg(report),
  };
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  return Object.keys(files).map((n) => join(dir, n));
}

/**
 * Render in the requested format.
 * @param {import('./inspect.js').Report} report @param {string} format @param {{color: boolean, verbose: boolean}} o
 */
function render(report, format, o) {
  if (format === 'terminal') return toTerminal(report, o) + '\n';
  if (format === 'md') return toMarkdown(report);
  if (format === 'json') return JSON.stringify(toJson(report), null, 2) + '\n';
  if (format === 'html') return toHtml(report);
  if (format === 'sarif') return JSON.stringify(toSarif(report), null, 2) + '\n';
  throw new UsageError(`Unknown --format ${format} (terminal, md, json, html, sarif)`);
}

/**
 * Entry point.
 * @param {string[]} argv
 * @param {Partial<IO>} [ioOver]
 * @returns {Promise<number>} exit code
 */
export async function main(argv, ioOver = {}) {
  const io = { ...defaultIO(), ...ioOver };
  try {
    const a = parseArgs(argv);
    if (a.flags.version) {
      io.out(`${VERSION}\n`);
      return 0;
    }
    const cmd = a._[0] && !a._[0].startsWith('-') ? a._[0] : a._.length ? '' : Object.keys(a.flags).length && !a.flags.help ? 'check' : 'help';
    if (a.flags.help || cmd === 'help' || cmd === '') {
      io.out(HELP + '\n');
      return cmd === '' ? 2 : 0;
    }
    const color = !a.flags['no-color'] && !io.env.NO_COLOR && !!io.isTTY && !str(a, 'output');
    if (cmd === 'reqs') {
      const file = a._[1];
      if (!file) throw new UsageError('Usage: spec-drift reqs <spec>');
      const { title, requirements } = parseSpec(readInput(resolve(io.cwd, file), MAX_SPEC_BYTES, 'Spec'));
      if (str(a, 'format') === 'json') io.out(JSON.stringify({ title, requirements }, null, 2) + '\n');
      else {
        io.out(`${title}: ${requirements.length} requirement${requirements.length === 1 ? '' : 's'}\n`);
        for (const r of requirements) {
          const q = r.quantities.map((x) => `${x.op === 'max' ? '<=' : x.op === 'min' ? '>=' : '='}${x.value} ${x.unit}`).join(', ');
          io.out(`  ${r.id.padEnd(8)} L${String(r.line).padEnd(5)} ${r.text.length > 56 ? r.text.slice(0, 55) + '…' : r.text}${q ? `  [${q}]` : ''}\n`);
        }
      }
      return 0;
    }
    if (cmd === 'demo') {
      const args = ['--spec', 'docs/specs/team-invites.md', '--root', DEMO_DIR, '--diff', join(DEMO_DIR, 'pr.diff'), '--pr', join(DEMO_DIR, 'pr.md'), '--label', 'PR #142'];
      const b = parseArgs(args);
      for (const [k, v] of Object.entries(a.flags)) if (!['spec', 'root', 'diff', 'pr', 'label', 'range', 'github', 'commits'].includes(k)) b.flags[k] = v;
      delete b.flags.spec; // the demo finds its spec from the link in the PR description
      return await finish(b, io, color);
    }
    if (cmd !== 'check') throw new UsageError(`Unknown command: ${cmd}. Run spec-drift --help.`);
    return await finish(a, io, color);
  } catch (e) {
    if (e instanceof UsageError || /** @type {any} */ (e)?.code === 'ENOENT') {
      io.err(`spec-drift: ${/** @type {Error} */ (e).message}\n`);
      return 2;
    }
    io.err(`spec-drift: ${/** @type {Error} */ (e)?.message ?? e}\n`);
    return 2;
  }
}

/**
 * Run check, write outputs, apply gates.
 * @param {Args} a @param {IO} io @param {boolean} color
 */
async function finish(a, io, color) {
  const cfg = loadConfig(str(a, 'config'), io.cwd);
  const failUnder = num(str(a, 'fail-under'), 'fail-under', 100) ?? cfg.failUnder;
  const maxBad = num(str(a, 'max-contradictions'), 'max-contradictions');
  const maxUn = num(str(a, 'max-unspecified'), 'max-unspecified');
  const format = str(a, 'format') ?? 'terminal';
  if (!['terminal', 'md', 'json', 'html', 'sarif'].includes(format)) throw new UsageError(`Unknown --format ${format} (terminal, md, json, html, sarif)`);
  const { report, prRef } = await runCheck(a, io);

  if (a.flags.llm) {
    if (a.flags['dry-run']) {
      const p = detectProvider(io.env);
      io.err(`spec-drift: --llm --dry-run. Provider: ${p ? `${p.name} (${p.model})` : 'none configured'}. These payloads would be sent, one request each:\n`);
      for (const x of payloads(report)) io.err(`--- ${x.target}\n${x.prompt}\n`);
    } else await llmReview(report, { env: io.env, fetchImpl: io.fetchImpl, log: (s) => io.err(s + '\n') });
  }

  const text = render(report, format, { color: color && format === 'terminal', verbose: !!a.flags.verbose });
  if (str(a, 'output')) writeFileSync(resolve(io.cwd, /** @type {string} */ (str(a, 'output'))), text);
  else io.out(text);
  if (str(a, 'out')) {
    const files = writeAll(report, resolve(io.cwd, /** @type {string} */ (str(a, 'out'))));
    io.err(`spec-drift: wrote ${files.length} files to ${str(a, 'out')}\n`);
  }
  if (str(a, 'card')) writeFileSync(resolve(io.cwd, /** @type {string} */ (str(a, 'card'))), toSvg(report));
  if (a.flags.badge) io.err(`Badge: ${badge(report).markdown}\n`);
  if (a.flags.comment) {
    if (!io.env.GITHUB_TOKEN) io.err('spec-drift: --comment needs GITHUB_TOKEN (set it from secrets.GITHUB_TOKEN in the workflow). Skipped.\n');
    else if (!prRef) io.err('spec-drift: --comment needs a pull request (run on a pull_request event, or pass --github owner/repo#N). Skipped.\n');
    else {
      const how = await upsertComment({ ...prRef, body: toMarkdown(report, { comment: true }), token: io.env.GITHUB_TOKEN, fetchImpl: io.fetchImpl, env: io.env });
      io.err(`spec-drift: PR comment ${how} on ${prRef.repo}#${prRef.number}\n`);
    }
  }

  const s = report.summary;
  const fails = [];
  if (failUnder !== undefined && (s.fidelity ?? 100) < failUnder) fails.push(`spec fidelity ${s.fidelity}% is below ${failUnder}%`);
  if (maxBad !== undefined && s.contradicted > maxBad) fails.push(`${s.contradicted} out of tolerance (max ${maxBad})`);
  if (maxUn !== undefined && s.unspecified > maxUn) fails.push(`${s.unspecified} unspecified files (max ${maxUn})`);
  if (fails.length) {
    io.err(`spec-drift: gate failed: ${fails.join('; ')}. ${finding(report)}.\n`);
    return 1;
  }
  return 0;
}
