// The inspection: spec requirements vs changed code → covered, contradicted, untouched, unspecified.
import { parseDiff } from './diff.js';
import { parseSpec } from './spec.js';
import { chunksOf, idfOf, measure, scoreChunk, NOISE_FILE } from './map.js';
import { claimedIds } from './discover.js';
import { posix } from './util.js';

/** @typedef {import('./spec.js').Requirement} Requirement */
/** @typedef {import('./map.js').Chunk} Chunk */
/** @typedef {import('./map.js').Evidence} Evidence */
/** @typedef {import('./map.js').Measurement} Measurement */

/**
 * @typedef {'covered'|'contradicted'|'untouched'} Status
 */

/**
 * @typedef {object} Characteristic   one requirement, inspected
 * @property {number} n                balloon number (1-based, spec order)
 * @property {Requirement} req
 * @property {Status} status
 * @property {number} confidence       best mapping score 0..1
 * @property {Evidence[]} evidence     strongest first
 * @property {Measurement[]} measurements
 * @property {boolean} tested
 * @property {boolean} claimed         the PR description names this requirement
 */

/**
 * @typedef {object} Unspecified
 * @property {string} file
 * @property {'added'|'deleted'|'modified'|'renamed'} status
 * @property {number} lines            meaningful changed lines without a requirement
 * @property {{start: number, end: number, label: string, excerpt: string[]}[]} chunks
 * @property {boolean} wholeFile       no chunk of this file maps to the spec
 */

/**
 * @typedef {object} Summary
 * @property {number} requirements
 * @property {number} covered          in tolerance (not contradicted)
 * @property {number} contradicted
 * @property {number} untouched
 * @property {number} unspecified      files with changes the spec does not describe
 * @property {number} tested
 * @property {number|null} fidelity    percent, null when nothing was inspected
 * @property {number} coverage         percent of requirements touched by the change
 * @property {number} files            changed files considered
 * @property {number} ignoredFiles
 * @property {number} chunks
 * @property {number} measured         numeric checks made
 */

/**
 * @typedef {object} Report
 * @property {string} title
 * @property {string} specPath
 * @property {string} specFound        how the spec was located
 * @property {string} change           what was inspected ("PR #142", "main..HEAD", "pr.diff")
 * @property {string} changeTitle
 * @property {Characteristic[]} characteristics
 * @property {Unspecified[]} unspecified
 * @property {{file: string, added: number, removed: number}|null} specChanged  the spec itself was edited in this change
 * @property {string[]} claimedMissing IDs the PR claims to implement that no code maps to
 * @property {Summary} summary
 * @property {{threshold: number, expectAll: boolean}} options
 * @property {{target: string, note: string, provider: string}[]} [llm]   optional, unverified review notes
 */

/**
 * @typedef {object} InspectInput
 * @property {string} spec            spec text
 * @property {string} specPath
 * @property {string} [specFound]
 * @property {string} diff            unified diff text
 * @property {string} [prBody]        PR title + description (for claimed IDs)
 * @property {string} [change]
 * @property {string} [changeTitle]
 * @property {number} [threshold]     mapping score needed to count as covered (default 0.5)
 * @property {boolean} [expectAll]    count untouched requirements against fidelity
 * @property {RegExp[]} [ignore]      extra file patterns to ignore
 */

export const DEFAULT_THRESHOLD = 0.5;
/** A file needs this many meaningful unmapped lines to count as changed-but-unspecified. */
export const MIN_UNSPECIFIED_LINES = 3;

/**
 * Run the inspection.
 * @param {InspectInput} input
 * @returns {Report}
 */
export function inspect(input) {
  const threshold = input.threshold ?? DEFAULT_THRESHOLD;
  const specPath = posix(input.specPath);
  const { title, requirements } = parseSpec(input.spec);
  const files = parseDiff(input.diff);
  const isSpec = (/** @type {string} */ p) => p === specPath || specPath.endsWith(`/${p}`) || p.endsWith(`/${specPath.replace(/^(\.\/)+/, '')}`);
  const specFile = files.find((f) => isSpec(f.path));
  const ignored = (/** @type {string} */ p) => isSpec(p) || NOISE_FILE.test(p) || (input.ignore ?? []).some((re) => re.test(p));
  const considered = files.filter((f) => !ignored(f.path));
  const chunks = chunksOf(considered).filter((c) => !c.trivial);
  const idf = idfOf(requirements);
  const claimed = claimedIds(input.prBody ?? '', requirements.map((r) => r.id));
  const measurements = measure(chunks, requirements, idf);

  /** @type {Map<string, number>} chunk id → best score over requirements */
  const chunkBest = new Map();
  const characteristics = requirements.map((req, i) => {
    /** @type {Evidence[]} */ const evidence = [];
    for (const c of chunks) {
      const s = scoreChunk(c, req, idf, { claimed });
      if (s.score > (chunkBest.get(c.id) ?? 0)) chunkBest.set(c.id, s.score);
      if (s.score >= threshold) evidence.push({ chunk: c.id, file: c.file, line: c.start, label: c.label, test: c.test, score: s.score, signals: s.signals });
    }
    const ms = measurements.get(req.id) ?? [];
    for (const m of ms) {
      const c = chunks.find((x) => x.file === m.file && x.start <= m.line && x.end >= m.line);
      if (c) chunkBest.set(c.id, Math.max(chunkBest.get(c.id) ?? 0, 0.85));
      const known = evidence.find((e) => e.file === m.file && c && e.chunk === c.id);
      const sig = { kind: /** @type {const} */ ('constant'), weight: 0.85, detail: `${m.constant} = ${m.expr}` };
      if (known) known.signals.push(sig);
      else evidence.push({ chunk: c?.id ?? `${m.file}:${m.line}`, file: m.file, line: m.line, label: m.constant, test: false, score: 0.85, signals: [sig] });
    }
    evidence.sort((a, b) => b.score - a.score || a.file.localeCompare(b.file) || a.line - b.line);
    const contradicted = ms.some((m) => !m.pass);
    const touched = evidence.some((e) => !e.test) || ms.length > 0;
    const testedOnly = !touched && evidence.some((e) => e.test);
    /** @type {Status} */
    const status = contradicted ? 'contradicted' : touched || testedOnly ? 'covered' : 'untouched';
    return {
      n: i + 1,
      req,
      status,
      confidence: evidence.length ? evidence[0].score : Math.max(0, ...chunks.map((c) => scoreChunk(c, req, idf).score)),
      evidence,
      measurements: ms,
      tested: evidence.some((e) => e.test),
      claimed: claimed.has(req.id),
    };
  });

  // Changed-but-unspecified: meaningful non-test chunks that map to no requirement.
  /** @type {Map<string, Unspecified>} */ const byFile = new Map();
  for (const c of chunks) {
    if (c.test || (chunkBest.get(c.id) ?? 0) >= threshold) continue;
    const meaningful = c.lines.filter((l) => l.text.trim() && !/^\s*(\/\/|#|\*|\/\*)/.test(l.text) && !/^[{}()[\];,\s]+$/.test(l.text) && !/^\s*(pass|end|break|else:?|\}\s*else\s*\{)\s*$/.test(l.text)).length;
    if (meaningful < 2) continue;
    const f = /** @type {import('./diff.js').FileDiff} */ (considered.find((x) => x.path === c.file));
    const u = byFile.get(c.file) ?? { file: c.file, status: f.status, lines: 0, chunks: [], wholeFile: false };
    u.lines += meaningful;
    u.chunks.push({ start: c.start, end: c.end, label: c.label, excerpt: c.lines.filter((l) => l.type === '+' && l.text.trim()).slice(0, 12).map((l) => l.text.replace(/\s+$/, '').slice(0, 160)) });
    byFile.set(c.file, u);
  }
  for (const [k, u] of byFile) if (u.lines < MIN_UNSPECIFIED_LINES) byFile.delete(k);
  for (const u of byFile.values()) u.wholeFile = !chunks.some((c) => c.file === u.file && !c.test && (chunkBest.get(c.id) ?? 0) >= threshold);
  const unspecified = [...byFile.values()].sort((a, b) => Number(b.wholeFile) - Number(a.wholeFile) || b.lines - a.lines || a.file.localeCompare(b.file));

  const covered = characteristics.filter((c) => c.status === 'covered').length;
  const contradicted = characteristics.filter((c) => c.status === 'contradicted').length;
  const untouched = characteristics.length - covered - contradicted;
  const expectAll = !!input.expectAll;
  const points = covered + contradicted + unspecified.length + (expectAll ? untouched : 0);
  const claimedMissing = [...claimed].filter((id) => characteristics.find((c) => c.req.id === id)?.status === 'untouched');

  return {
    title,
    specPath,
    specFound: input.specFound ?? 'given with --spec',
    change: input.change ?? 'diff',
    changeTitle: input.changeTitle ?? '',
    characteristics,
    unspecified,
    specChanged: specFile ? { file: specFile.path, added: specFile.added, removed: specFile.removed } : null,
    claimedMissing,
    summary: {
      requirements: characteristics.length,
      covered,
      contradicted,
      untouched,
      unspecified: unspecified.length,
      tested: characteristics.filter((c) => c.tested).length,
      fidelity: points ? Math.round((100 * covered) / points) : null,
      coverage: characteristics.length ? Math.round((100 * (covered + contradicted)) / characteristics.length) : 0,
      files: considered.length,
      ignoredFiles: files.length - considered.length,
      chunks: chunks.length,
      measured: characteristics.reduce((a, c) => a + c.measurements.length, 0),
    },
    options: { threshold, expectAll },
  };
}
