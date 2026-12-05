// Quantities: numbers with units in spec prose ("at most 50 invites per day", "within 300 ms")
// and numeric constants in code (`INVITE_TTL_DAYS = 7`, `ttlMs: 14 * 24 * 60 * 60 * 1000`).
// These are the dimensions spec-drift measures: nominal (spec) vs measured (code).
import { proseTerms, splitIdent } from './terms.js';

/**
 * @typedef {'time'|'size'|'percent'|'count'} Dimension
 * @typedef {'eq'|'max'|'min'} Op   eq: exactly; max: measured must be <= nominal; min: measured must be >= nominal
 */

/**
 * @typedef {object} Quantity
 * @property {number} value       as written
 * @property {string} unit        canonical unit label for display (days, ms, MB, %, or the counted noun)
 * @property {Dimension} dim
 * @property {number} base        value in base units (seconds, bytes, percent, count)
 * @property {Op} op
 * @property {string} raw         the matched text
 * @property {string[]} context   stems around the number (what is being measured)
 */

/** unit word → [display, dimension, factor to base] */
const UNITS = /** @type {Record<string, [string, Dimension, number]>} */ ({
  ms: ['ms', 'time', 0.001],
  msec: ['ms', 'time', 0.001],
  millisecond: ['ms', 'time', 0.001],
  milliseconds: ['ms', 'time', 0.001],
  s: ['seconds', 'time', 1],
  sec: ['seconds', 'time', 1],
  secs: ['seconds', 'time', 1],
  second: ['seconds', 'time', 1],
  seconds: ['seconds', 'time', 1],
  min: ['minutes', 'time', 60],
  mins: ['minutes', 'time', 60],
  minute: ['minutes', 'time', 60],
  minutes: ['minutes', 'time', 60],
  h: ['hours', 'time', 3600],
  hr: ['hours', 'time', 3600],
  hrs: ['hours', 'time', 3600],
  hour: ['hours', 'time', 3600],
  hours: ['hours', 'time', 3600],
  d: ['days', 'time', 86400],
  day: ['days', 'time', 86400],
  days: ['days', 'time', 86400],
  week: ['weeks', 'time', 604800],
  weeks: ['weeks', 'time', 604800],
  b: ['bytes', 'size', 1],
  byte: ['bytes', 'size', 1],
  bytes: ['bytes', 'size', 1],
  kb: ['KB', 'size', 1024],
  kib: ['KB', 'size', 1024],
  mb: ['MB', 'size', 1024 ** 2],
  mib: ['MB', 'size', 1024 ** 2],
  gb: ['GB', 'size', 1024 ** 3],
  gib: ['GB', 'size', 1024 ** 3],
  '%': ['%', 'percent', 1],
  percent: ['%', 'percent', 1],
  pct: ['%', 'percent', 1],
});

/** Words in a constant name that name a unit. */
const NAME_UNITS = /** @type {Record<string, string>} */ ({
  ms: 'ms', millis: 'ms', msec: 'ms', milliseconds: 'ms', sec: 'seconds', secs: 'seconds', seconds: 'seconds', s: 'seconds',
  min: 'minutes', mins: 'minutes', minutes: 'minutes', hours: 'hours', hrs: 'hours', hour: 'hours', h: 'hours', days: 'days', day: 'days', d: 'days',
  weeks: 'weeks', bytes: 'bytes', kb: 'kb', mb: 'mb', gb: 'gb', pct: '%', percent: '%',
});

const MAX_WORDS = /(?:at most|up to|no more than|not more than|maximum(?: of)?|max(?:imum)?\.?|within|under|less than|fewer than|below|a limit of|limited to|capped at)\s+$/i;
const MIN_WORDS = /(?:at least|no fewer than|no less than|not less than|minimum(?: of)?|min(?:imum)?\.?|more than|over|above|a minimum of)\s+$/i;

/** Words that are never the counted noun. */
const NOT_NOUN = new Set(['per', 'of', 'and', 'or', 'to', 'the', 'a', 'an', 'in', 'at', 'for', 'after', 'before', 'by', 'with', 'is', 'are', 'p95', 'p99']);

/**
 * Extract measurable quantities from a requirement sentence.
 * Skips numbers inside IDs (INV-12), versions (1.2.3), dates and percentiles (p95).
 * @param {string} text
 * @returns {Quantity[]}
 */
export function quantities(text) {
  const s = String(text);
  /** @type {Quantity[]} */ const out = [];
  const re = /(?<![\w.\-/:#])(\d+(?:[.,]\d+)?)(?![\w.\-/:]*\d)\s*(%|[a-zA-Z]+)?/g;
  let m;
  while ((m = re.exec(s))) {
    const before = s.slice(0, m.index);
    if (/\b[pP]$/.test(before) || /[A-Z]{2,}-$/.test(before)) continue;
    const value = Number(m[1].replace(',', '.'));
    if (!Number.isFinite(value)) continue;
    const word = (m[2] ?? '').toLowerCase();
    const op = MAX_WORDS.test(before) ? 'max' : MIN_WORDS.test(before) ? 'min' : 'eq';
    const words = proseTerms(s.slice(Math.max(0, m.index - 60), m.index).replace(/\b(?:at (?:most|least)|up to|no (?:more|fewer|less) than|within|under|over)\b/gi, ' ')).slice(-4);
    const after = s.slice(m.index + m[0].length, m.index + m[0].length + 40);
    let q;
    if (word && UNITS[word]) {
      const [unit, dim, f] = UNITS[word];
      q = { value, unit, dim, base: value * f };
    } else {
      // A counted noun: "50 invites", "12 characters", "25 items per page".
      const noun = word && !NOT_NOUN.has(word) && /^[a-z]{3,}$/.test(word) ? word : '';
      if (!noun && !op.startsWith('m')) continue; // bare numbers ("version 2") are not dimensions
      q = { value, unit: noun || 'count', dim: /** @type {Dimension} */ ('count'), base: value };
    }
    const context = [...words, ...proseTerms(q.dim === 'count' && q.unit !== 'count' ? q.unit : ''), ...proseTerms(after).slice(0, 3)];
    out.push({ ...q, op, raw: m[0].trim(), context: [...new Set(context)] });
  }
  return out;
}

/**
 * Evaluate a numeric expression safely: digits, _, ., + - * / and parentheses only. No eval.
 * @param {string} expr
 * @returns {number|null}
 */
export function evalNumeric(expr) {
  const src = String(expr).replace(/_/g, '').replace(/\s+/g, '');
  if (!src || src.length > 80 || !/^[\d.+\-*/()]+$/.test(src)) return null;
  let i = 0;
  /** @returns {number} */
  const num = () => {
    if (src[i] === '(') {
      i++;
      const v = add();
      if (src[i] !== ')') throw new Error('paren');
      i++;
      return v;
    }
    if (src[i] === '-') {
      i++;
      return -num();
    }
    const m = /^\d+(?:\.\d+)?/.exec(src.slice(i));
    if (!m) throw new Error('num');
    i += m[0].length;
    return Number(m[0]);
  };
  /** @returns {number} */
  const mul = () => {
    let v = num();
    while (src[i] === '*' || src[i] === '/') {
      const op = src[i++];
      const r = num();
      v = op === '*' ? v * r : v / r;
    }
    return v;
  };
  /** @returns {number} */
  const add = () => {
    let v = mul();
    while (src[i] === '+' || src[i] === '-') {
      const op = src[i++];
      const r = mul();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };
  try {
    const v = add();
    return i === src.length && Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

/**
 * @typedef {object} Constant
 * @property {string} name        identifier as written
 * @property {string[]} words     identifier words (lowercase)
 * @property {number} value       evaluated value
 * @property {string} expr        expression as written
 * @property {string|null} unit   unit implied by the name or a helper (days, ms ...) or null
 */

const ASSIGN = /^\s*(?:export\s+)?(?:(?:const|let|var|final|static|public|private|protected|readonly|val|def)\s+)*([A-Za-z_$][\w$]*)\s*(?::\s*[\w<>[\]| ]+)?\s*(?:=|:|:=)\s*(.+?)\s*[;,]?\s*(?:(?:\/\/|#).*)?$/;
const HELPER = /^(?:timedelta|Duration\.of|duration)\(?\s*(days|hours|minutes|seconds|milliseconds|Days|Hours|Minutes|Seconds|Millis)\s*[=(]\s*([\d_.]+)\s*\)?$/;

/**
 * Find a numeric constant on one line of code, or null.
 * Handles `NAME = 7`, `name: 14 * 24 * 60 * 60 * 1000,`, `MAX = 5_000`, `ttl = timedelta(days=14)`, `.env` style `NAME=7`.
 * @param {string} line
 * @returns {Constant|null}
 */
export function constantOn(line) {
  const m = ASSIGN.exec(line);
  if (!m) return null;
  const name = m[1];
  let expr = m[2].replace(/^['"`]|['"`]$/g, '').trim();
  let unit = null;
  const h = HELPER.exec(expr.replace(/^Duration\.of(\w+)\(/, 'Duration.of $1(').replace(/\s+/g, ''));
  if (h) {
    unit = NAME_UNITS[h[1].toLowerCase()] ?? NAME_UNITS[h[1].toLowerCase().replace(/s$/, '')] ?? null;
    if (h[1].toLowerCase().startsWith('milli')) unit = 'ms';
    expr = h[2];
  }
  const suffix = /^([\d_.]+)\s*(ms|s|m|h|d|kb|mb|gb)$/i.exec(expr);
  if (suffix) {
    const map = /** @type {Record<string,string>} */ ({ ms: 'ms', s: 'seconds', m: 'minutes', h: 'hours', d: 'days', kb: 'kb', mb: 'mb', gb: 'gb' });
    unit = map[suffix[2].toLowerCase()];
    expr = suffix[1];
  }
  const value = evalNumeric(expr);
  if (value === null) return null;
  const words = splitIdent(name);
  if (!unit) {
    // Units are suffixes (INVITE_TTL_DAYS, timeoutMs). MIN_ and MAX_ prefixes are not minutes.
    const k = words.length - 1;
    // MAX_INVITES_PER_DAY is a rate (a count per period), not a duration.
    if (k >= 0 && NAME_UNITS[words[k]] && !['per', 'every', 'each', 'a'].includes(words[k - 1])) unit = NAME_UNITS[words[k]];
  }
  return { name, words, value, expr: m[2].replace(/[;,]\s*$/, '').trim(), unit };
}

/**
 * Base-unit value and dimension of a constant, or null when the unit is unknown.
 * Unitless constants are treated as counts.
 * @param {Constant} c
 * @returns {{dim: Dimension, base: number}}
 */
export function constantBase(c) {
  if (!c.unit) return { dim: 'count', base: c.value };
  const u = UNITS[c.unit.toLowerCase()];
  return u ? { dim: u[1], base: c.value * u[2] } : { dim: 'count', base: c.value };
}

/**
 * Express a base-unit value in the unit of a quantity, for display ("7 days").
 * @param {number} base
 * @param {Quantity} q
 */
export function inUnitOf(base, q) {
  const f = q.dim === 'count' ? 1 : (Object.values(UNITS).find(([u, d]) => u === q.unit && d === q.dim)?.[2] ?? 1);
  const v = base / f;
  const r = Math.round(v * 100) / 100;
  return `${r}${q.unit === '%' ? '%' : q.unit === 'count' ? '' : ` ${q.unit}`}`;
}

/** Display a quantity's nominal with its operator ("<= 50 invites"). @param {Quantity} q */
export function nominal(q) {
  const u = q.unit === '%' ? '%' : q.unit === 'count' ? '' : ` ${q.unit}`;
  return `${q.op === 'max' ? 'at most ' : q.op === 'min' ? 'at least ' : ''}${q.value}${u}`;
}

/**
 * Is a measured base value inside the tolerance of a quantity?
 * @param {Quantity} q
 * @param {number} base
 */
export function inTolerance(q, base) {
  const eps = Math.abs(q.base) * 1e-9 + 1e-9;
  if (q.op === 'max') return base <= q.base + eps;
  if (q.op === 'min') return base >= q.base - eps;
  return Math.abs(base - q.base) <= eps;
}
