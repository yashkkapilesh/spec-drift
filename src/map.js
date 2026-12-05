// Map changed code to requirements, deterministically.
// Unit of analysis: a "chunk", one run of changed lines inside a hunk, split at top-level
// declarations and test cases, so a big new file is judged function by function.
import { changed, trivialHunk } from './diff.js';
import { codeTerms, pathTerms, proseTerms, splitIdent, stem } from './terms.js';
import { routeKey } from './spec.js';
import { constantOn, constantBase, inTolerance } from './numbers.js';

/** @typedef {import('./diff.js').FileDiff} FileDiff */
/** @typedef {import('./diff.js').DiffLine} DiffLine */
/** @typedef {import('./spec.js').Requirement} Requirement */
/** @typedef {import('./numbers.js').Quantity} Quantity */
/** @typedef {import('./numbers.js').Constant} Constant */

/**
 * @typedef {object} Chunk
 * @property {string} id
 * @property {string} file
 * @property {number} start        first changed line (new side, or old side for deletions)
 * @property {number} end
 * @property {DiffLine[]} lines    changed lines only
 * @property {boolean} test        lives in a test file
 * @property {boolean} trivial     only imports, comments, brackets or whitespace
 * @property {string} label        function / test name / first line, for display
 * @property {Set<string>} nameTerms  terms of the declared name (empty when the chunk declares nothing)
 * @property {string[]} testNames
 * @property {Set<string>} terms
 * @property {Set<string>} pathTerms
 * @property {string} text         changed text, for identifier lookups
 * @property {{constant: Constant, line: number, source: string, old: Constant|null}[]} constants
 */

/**
 * @typedef {object} Signal
 * @property {'id'|'identifier'|'route'|'terms'|'name'|'test'|'path'|'constant'|'claimed'} kind
 * @property {number} weight
 * @property {string} detail
 */

/**
 * @typedef {object} Evidence
 * @property {string} chunk
 * @property {string} file
 * @property {number} line
 * @property {string} label
 * @property {boolean} test
 * @property {number} score
 * @property {Signal[]} signals
 */

/**
 * @typedef {object} Measurement
 * @property {Quantity} quantity
 * @property {string} constant     identifier
 * @property {string} expr
 * @property {number} base
 * @property {boolean} pass
 * @property {string} file
 * @property {number} line
 * @property {string} source       the code line as written
 * @property {{expr: string, base: number}|null} previous   value before this change, when the diff shows it
 */

export const TEST_FILE = /(^|\/)(tests?|__tests__|spec|e2e|cypress|playwright)\/|[._-](test|spec)\.[a-z]+$|(^|\/)test_[^/]+\.py$|_test\.(go|py|rb)$|Tests?\.(java|kt|cs|swift)$/i;

export const NOISE_FILE = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb|poetry\.lock|Pipfile\.lock|uv\.lock|Cargo\.lock|go\.sum|Gemfile\.lock|composer\.lock|CHANGELOG(\.md)?|LICENSE)$|(^|\/)(dist|build|vendor|node_modules|coverage|__snapshots__|\.github)\/|\.(min\.js|map|snap|lock|svg|png|jpe?g|gif|webp|ico|pdf|woff2?|ttf|md|mdx|txt|rst)$/i;

const DECL = /^(?:export\s+|async\s+|public\s+|private\s+|protected\s+|static\s+|pub\s+)*(?:function|def|class|const|let|var|func|fn|interface|type|enum|struct|impl|module|[A-Za-z_$][\w$]*\s*(?:\.\s*\w+\s*)*\()/;
const TEST_CASE = /^\s*(?:it|test|describe|context|scenario)(?:\.\w+)?\s*\(\s*(['"`])(.+?)\1|^\s*(?:async\s+)?def\s+(test_\w+)|^\s*func\s+(Test\w+)|^\s*(?:public\s+)?void\s+(test\w+|should\w+)\s*\(/;

/**
 * Split files into chunks of changed lines.
 * @param {FileDiff[]} files
 * @returns {Chunk[]}
 */
export function chunksOf(files) {
  /** @type {Chunk[]} */ const out = [];
  for (const f of files) {
    if (f.binary) continue;
    const isTest = TEST_FILE.test(f.path);
    const fileTerms = new Set(pathTerms(f.path));
    for (const h of f.hunks) {
      /** @type {DiffLine[][]} */ const runs = [];
      /** @type {DiffLine[]} */ let cur = [];
      let gap = 0;
      for (const l of h.lines) {
        if (l.type === ' ') {
          gap++;
          if (gap >= 3 && cur.length) {
            runs.push(cur);
            cur = [];
          }
          continue;
        }
        gap = 0;
        const t = l.text;
        const boundary = isTest ? TEST_CASE.test(t) && !/^\s*describe/.test(t) : DECL.test(t) && !/^\s/.test(t);
        const replacing = l.type === '+' && cur.length > 0 && cur.every((x) => x.type === '-');
        if (boundary && !replacing && cur.some((x) => x.text.trim())) {
          runs.push(cur);
          cur = [];
        }
        cur.push(l);
      }
      if (cur.length) runs.push(cur);
      // Merge runs of blank lines / lone brackets into the previous run.
      /** @type {DiffLine[][]} */ const merged = [];
      for (const r of runs) {
        const meaningful = r.some((x) => x.text.trim() && !/^[{}()[\];,]+$/.test(x.text.trim()));
        if (!meaningful && merged.length) merged[merged.length - 1].push(...r);
        else merged.push(r);
      }
      for (const r of merged) {
        const lines = r.filter((x) => x.type !== ' ');
        if (!lines.length) continue;
        const nums = lines.map((x) => /** @type {number} */ (x.newLine ?? x.oldLine));
        const text = lines.map((x) => x.text).join('\n');
        const testNames = [];
        for (const x of lines) {
          const m = TEST_CASE.exec(x.text);
          if (m) testNames.push((m[2] ?? m[3] ?? m[4] ?? m[5] ?? '').replace(/_/g, ' '));
        }
        const constants = [];
        for (const x of lines) {
          if (x.type !== '+') continue;
          const c = constantOn(x.text);
          if (!c) continue;
          const oldLine = h.lines.find((y) => y.type === '-' && constantOn(y.text)?.name === c.name);
          const old = oldLine ? constantOn(oldLine.text) : null;
          constants.push({ constant: c, line: /** @type {number} */ (x.newLine), source: x.text.trim().slice(0, 160), old: old && old.value !== c.value ? old : null });
        }
        const first = lines.find((x) => x.text.trim())?.text.trim() ?? '';
        const declared = labelOf(lines);
        const label = testNames[0] ? `test: ${testNames[0]}` : declared || first.slice(0, 80);
        const chunkHunk = /** @type {import('./diff.js').Hunk} */ ({ ...h, lines });
        out.push({
          id: `${f.path}:${Math.min(...nums)}`,
          file: f.path,
          start: Math.min(...nums),
          end: Math.max(...nums),
          lines,
          test: isTest,
          trivial: trivialHunk(chunkHunk),
          label,
          nameTerms: new Set(isTest ? [] : codeTerms(declared.replace(/^\w+\.(get|post|put|patch|delete|route|use) /, '').replace(/\/api\b|:\w+|\{\w+\}/g, ' '))),
          testNames,
          terms: new Set([...codeTerms(text), ...proseTerms(testNames.join(' '))]),
          pathTerms: fileTerms,
          text,
          constants,
        });
      }
    }
  }
  return out;
}

/** Name of the first declaration in a run of lines. @param {DiffLine[]} lines */
function labelOf(lines) {
  for (const l of lines) {
    const t = l.text.trim();
    const m =
      /^(?:export\s+)?(?:async\s+)?(?:function|def|func|fn|class|interface|type|enum|struct)\s+([A-Za-z_$][\w$]*)/.exec(t) ??
      /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)/.exec(t) ??
      /^([A-Za-z_$][\w$]*\.(?:get|post|put|patch|delete|route|use)\(\s*['"`][^'"`]+['"`])/.exec(t);
    if (m) return m[1].replace(/\(\s*['"`]/, ' ').replace(/['"`]$/, '');
  }
  return '';
}

/** Unit words never count as shared meaning between a constant name and a requirement. */
const UNIT_STEMS = new Set(['ms', 'millis', 'msec', 'sec', 'second', 'min', 'minut', 'hour', 'hr', 'day', 'week', 'byte', 'kb', 'mb', 'gb', 'pct', 'percent'].map((w) => stem(w)));
/** Words in constant names that say "a number" rather than what it measures. */
const GENERIC = new Set(['count', 'num', 'number', 'total', 'size', 'default', 'limit', 'value', 'amount', 'length', 'len'].map((w) => stem(w)));

/**
 * Inverse document frequency of each term across requirements.
 * @param {Requirement[]} reqs
 */
export function idfOf(reqs) {
  /** @type {Map<string, number>} */ const df = new Map();
  for (const r of reqs) for (const t of new Set(r.terms)) df.set(t, (df.get(t) ?? 0) + 1);
  const n = reqs.length;
  /** @param {string} t */
  const idf = (t) => Math.log((n + 1) / ((df.get(t) ?? 0) + 0.5));
  /** True for terms in more than 40% of requirements (they say little on their own). */
  idf.common = (/** @type {string} */ t) => n >= 3 && (df.get(t) ?? 0) / n > 0.4;
  return idf;
}

const TOP_K = 5;

/**
 * @param {((t: string) => number) & {common?: (t: string) => boolean}} idf
 * @param {string} t
 */
const isCommon = (idf, t) => (idf.common ? idf.common(t) : idf(t) < 0.9);

/**
 * Weighted share of a requirement's terms found in a set.
 * @param {string[]} reqTerms
 * @param {Set<string>} found
 * @param {(t: string) => number} idf
 */
export function overlap(reqTerms, found, idf) {
  const uniq = [...new Set(reqTerms)];
  if (!uniq.length) return { score: 0, shared: /** @type {string[]} */ ([]) };
  let total = 0;
  let hit = 0;
  const shared = [];
  const weights = [];
  for (const t of uniq) {
    const w = idf(t);
    total += w;
    weights.push(w);
    if (found.has(t)) {
      hit += w;
      shared.push(t);
    }
  }
  // Long requirements are not penalised for their filler: matching the TOP_K most
  // distinctive terms' worth of meaning is a full match.
  const top = weights.sort((a, b) => b - a).slice(0, TOP_K).reduce((a, w) => a + w, 0);
  const denom = Math.min(total, top);
  return { score: denom ? Math.min(1, hit / denom) : 0, shared };
}

/** Route literals in code ("/api/invites/:id"). @param {string} text */
function routesIn(text) {
  return [...text.matchAll(/['"`](\/[\w\-/:{}<>[\].]*)['"`]/g)].map((m) => routeKey(m[1]));
}

/**
 * Score how strongly a chunk implements a requirement.
 * @param {Chunk} c
 * @param {Requirement} r
 * @param {(t: string) => number} idf
 * @param {{claimed?: Set<string>}} [o]
 * @returns {{score: number, signals: Signal[]}}
 */
export function scoreChunk(c, r, idf, o = {}) {
  /** @type {Signal[]} */ const signals = [];
  if (r.explicitId && new RegExp(`(^|[^A-Za-z0-9])${r.id.replace(/[.]/g, '\\.')}(?![0-9])`).test(c.text)) signals.push({ kind: 'id', weight: 0.95, detail: `mentions ${r.id}` });
  const lower = c.text.toLowerCase();
  const routes = routesIn(c.text);
  for (const ident of r.idents) {
    if (ident.startsWith('"')) {
      if (lower.includes(ident.slice(1, -1).toLowerCase())) signals.push({ kind: 'identifier', weight: 0.8, detail: `shows ${ident}` });
    } else if (ident.startsWith('/')) {
      if (routes.includes(routeKey(ident))) signals.push({ kind: 'route', weight: 0.8, detail: `route ${ident}` });
    } else if (lower.includes(ident.toLowerCase())) signals.push({ kind: 'identifier', weight: 0.8, detail: `names ${ident}` });
  }
  const t = overlap(r.terms, c.terms, idf);
  // The declared name (function, constant, route) is the strongest summary of what a chunk does.
  // A name that is mostly about something else (trackInviteAccepted vs "accept an invite") weakens the match.
  const distinctive = [...c.nameTerms].filter((w) => !isCommon(idf, w));
  const named = distinctive.filter((w) => r.terms.includes(w));
  const share = distinctive.length ? named.length / distinctive.length : 1;
  const termWeight = Math.min(0.9, t.score) * (0.6 + 0.4 * share);
  if (t.shared.length >= 2 || (t.shared.length === 1 && t.score >= 0.34)) signals.push({ kind: c.test ? 'test' : 'terms', weight: Math.round(termWeight * 1000) / 1000, detail: `shares ${t.shared.slice(0, 4).join(', ')}` });
  if (named.length && t.shared.length >= 2 && t.score >= 0.35) signals.push({ kind: 'name', weight: Math.round(0.35 * share * share * 1000) / 1000, detail: `name ${c.label}` });
  const p = overlap(r.terms, c.pathTerms, idf);
  if (p.shared.length && p.score >= 0.12 && signals.length) signals.push({ kind: 'path', weight: 0.12, detail: `path ${c.file}` });
  if (o.claimed?.has(r.id) && signals.length) signals.push({ kind: 'claimed', weight: 0.1, detail: `PR description claims ${r.id}` });
  const score = 1 - signals.reduce((acc, s) => acc * (1 - s.weight), 1);
  return { score: Math.round(score * 1000) / 1000, signals };
}

/**
 * Match code constants to requirement quantities and measure them against the spec.
 * A constant is matched to the quantity whose context shares the most meaning with its
 * name (unit words excluded), in a compatible dimension.
 * @param {Chunk[]} chunks
 * @param {Requirement[]} reqs
 * @param {(t: string) => number} idf
 * @returns {Map<string, Measurement[]>} requirement id → measurements
 */
export function measure(chunks, reqs, idf) {
  /** @type {Map<string, Measurement[]>} */ const out = new Map();
  for (const c of chunks) {
    if (c.test) continue;
    for (const { constant, line, source, old } of c.constants) {
      const unitWord = constant.unit ? stem(constant.unit.toLowerCase()) : '';
      const nameTerms = new Set(codeTerms(constant.name).filter((w) => !GENERIC.has(w) && !(constant.unit && (UNIT_STEMS.has(w) || w === unitWord))));
      if (!nameTerms.size) continue;
      const { dim, base } = constantBase(constant);
      /** @type {{r: Requirement, q: Quantity, score: number, shared: number}|null} */ let best = null;
      let tie = false;
      for (const r of reqs) {
        for (const q of r.quantities) {
          if (q.dim !== dim) continue;
          const ctx = new Set([...q.context, ...r.terms].filter((w) => !GENERIC.has(w) && !(q.dim !== 'count' && UNIT_STEMS.has(w))));
          const shared = [...nameTerms].filter((w) => ctx.has(w));
          if (!shared.length) continue;
          const nounHit = q.dim === 'count' && q.unit !== 'count' && nameTerms.has(stem(q.unit.toLowerCase()));
          const score = shared.reduce((a, w) => a + idf(w), 0) + (nounHit ? 0.5 : 0) + (q.context.some((w) => nameTerms.has(w)) ? 0.25 : 0);
          // Weak single-term matches on very common terms are not evidence.
          if (shared.length === 1 && isCommon(idf, shared[0]) && !nounHit) continue;
          if (!best || score > best.score + 1e-9) {
            best = { r, q, score, shared: shared.length };
            tie = false;
          } else if (Math.abs(score - best.score) <= 1e-9 && best.q !== q) tie = true;
        }
      }
      if (!best || tie) continue;
      const prev = old ? { expr: old.expr, base: constantBase(old).base } : null;
      const m = { quantity: best.q, constant: constant.name, expr: constant.expr, base, pass: inTolerance(best.q, base), file: c.file, line, source, previous: prev };
      out.set(best.r.id, [...(out.get(best.r.id) ?? []), m]);
    }
  }
  return out;
}

/** Words of a chunk label, for display. @param {string} s */
export const words = (s) => splitIdent(s).join(' ');
