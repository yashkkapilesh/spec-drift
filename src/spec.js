// Extract requirements from a spec / PRD: Markdown bullets and sentences with shall/must/should,
// EARS clauses, acceptance-criteria lists, ID-led items, requirement tables and Gherkin scenarios.
import { proseTerms } from './terms.js';
import { quantities } from './numbers.js';

/** @typedef {import('./numbers.js').Quantity} Quantity */

/**
 * @typedef {object} Requirement
 * @property {string} id           explicit (INV-3, FR-012, AC-2) or generated (R-01)
 * @property {boolean} explicitId
 * @property {string} text         requirement sentence, inline Markdown removed
 * @property {number} line         1-based line in the spec
 * @property {string} section      nearest heading
 * @property {'modal'|'ears'|'criterion'|'scenario'|'table'|'id'} kind
 * @property {string[]} terms      content stems
 * @property {string[]} idents     code identifiers, routes and file names named in the requirement
 * @property {Quantity[]} quantities
 */

const ID_RE = /\b([A-Z][A-Z0-9]{0,9}-\d{1,4}(?:\.\d+)?)\b/;
const LEAD_ID_RE = /^(?:\*\*|__)?\[?([A-Z][A-Z0-9]{0,9}-\d{1,4}(?:\.\d+)?)\]?(?:\*\*|__)?\s*[:.)\-–]?\s*(?:\*\*|__)?\s*/;
const MODAL_RE = /\b(shall|must|should|will|is required to|are required to|has to|have to|needs? to|cannot|can't|may not|must not)\b/i;
const CAN_RE = /^(?:an?\s+|the\s+)?[\w\s'-]{0,40}?\b(can|could)\b/i;
const EARS_RE = /^(when|whenever|while|if|where|once|upon|after|before)\b/i;
const REQ_HEADING = /require|acceptance|criteria|behaviou?r|rules?\b|functional|scope|stories|story|constraints|non-functional|nfr|must|scenarios?|specification/i;
const SKIP_HEADING = /non-goals?|out of scope|open questions?|background|problem|context|glossary|appendix|references?|changelog|history|risks?|alternatives|motivation|summary|overview|metrics|success|faq|notes?/i;

/**
 * Remove inline Markdown (links keep their text, code keeps its content).
 * @param {string} s
 */
export function stripInline(s) {
  return String(s)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/(\*\*|__|~~)/g, '')
    .replace(/(?<![\w*])[*_](?=\S)|(?<=\S)[*_](?![\w*])/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Code identifiers, routes and file names mentioned in requirement text.
 * @param {string} raw requirement text with Markdown intact
 * @returns {string[]}
 */
export function identifiers(raw) {
  const out = new Set();
  for (const m of String(raw).matchAll(/`([^`]{2,80})`/g)) out.add(m[1].trim());
  // Quoted UI copy ("Invite expired") is checkable verbatim.
  for (const m of String(raw).matchAll(/["\u201c]([^"\u201d]{6,80})["\u201d]/g)) if (/\s/.test(m[1].trim())) out.add(`"${m[1].trim()}"`);
  for (const m of String(raw).matchAll(/(?:^|\s)((?:GET|POST|PUT|PATCH|DELETE)\s+)?(\/[a-z0-9_\-/:{}.]+[a-z0-9}])/gi)) out.add(m[2]);
  for (const m of String(raw).matchAll(/\b([A-Z][A-Z0-9]*_[A-Z0-9_]+|[a-z]+[A-Z][A-Za-z0-9]+|[a-z0-9]+_[a-z0-9_]+)\b/g)) out.add(m[1]);
  for (const m of String(raw).matchAll(/\b([\w-]+\.(?:ts|tsx|js|jsx|py|go|rb|java|kt|rs|sql|yml|yaml|json))\b/g)) out.add(m[1]);
  return [...out].filter((x) => !/^[A-Z][A-Z0-9]{0,9}-\d+$/.test(x) && x.length >= 3);
}

/**
 * Normalise a route for comparison: params become ":", trailing slash removed.
 * @param {string} r
 */
export function routeKey(r) {
  return String(r)
    .toLowerCase()
    .replace(/\{[^}]+\}|:[a-z_]+|\[[^\]]+\]|<[^>]+>/g, ':')
    .replace(/\/+$/, '');
}

/**
 * @param {string} text
 * @param {string} heading
 * @param {boolean} inList
 * @param {boolean} reqSection
 * @returns {Requirement['kind']|null}
 */
function classify(text, heading, inList, reqSection) {
  if (EARS_RE.test(text) && MODAL_RE.test(text)) return 'ears';
  if (MODAL_RE.test(text)) return 'modal';
  if (CAN_RE.test(text) && reqSection) return 'modal';
  if (reqSection && inList && /acceptance|criteria/i.test(heading)) return 'criterion';
  if (reqSection && inList && text.split(/\s+/).length >= 4) return 'criterion';
  return null;
}

/**
 * Parse a spec into requirements.
 * @param {string} source
 * @returns {{title: string, requirements: Requirement[]}}
 */
export function parseSpec(source) {
  const lines = String(source).replace(/\r\n?/g, '\n').split('\n');
  /** @type {Requirement[]} */ const reqs = [];
  let title = '';
  let heading = '';
  let reqSection = false;
  let skip = false;
  let fence = false;
  let inComment = false;
  /** @type {{text: string, line: number, steps: string[]}|null} */ let scenario = null;
  /** @type {{raw: string, line: number, list: boolean}|null} */ let block = null;
  /** @type {string[]|null} */ let tableHead = null;

  const push = (/** @type {string} */ raw, /** @type {number} */ line, /** @type {boolean} */ list, /** @type {Requirement['kind']|null} */ forced = null) => {
    let body = raw.trim();
    let id = '';
    const lead = LEAD_ID_RE.exec(body);
    if (lead) {
      id = lead[1];
      body = body.slice(lead[0].length);
    }
    const text = stripInline(body).replace(/^\[[ xX]\]\s*/, '');
    if (!text || text.length < 8) return;
    if (skip && !id) return;
    const kind = forced ?? (id && text.split(/\s+/).length >= 3 ? (classify(text, heading, list, true) ?? 'id') : classify(text, heading, list, reqSection));
    if (!kind) return;
    reqs.push({ id, explicitId: !!id, text, line, section: heading, kind, terms: proseTerms(text), idents: identifiers(body), quantities: quantities(text) });
  };
  const flushBlock = () => {
    if (block) push(block.raw, block.line, block.list);
    block = null;
  };
  const flushScenario = () => {
    if (scenario) {
      const text = `${scenario.text}: ${scenario.steps.join(' ')}`;
      // Only the outcome steps (Then, and the And/But after it) state measurable expectations.
      const thenAt = scenario.steps.findIndex((x) => /^Then\b/.test(x));
      const outcome = thenAt >= 0 ? scenario.steps.slice(thenAt).join(' ') : '';
      reqs.push({ id: '', explicitId: false, text, line: scenario.line, section: heading, kind: 'scenario', terms: proseTerms(text), idents: identifiers(text), quantities: quantities(outcome) });
    }
    scenario = null;
  };

  lines.forEach((rawLine, i) => {
    const n = i + 1;
    let line = rawLine;
    if (inComment) {
      if (line.includes('-->')) {
        inComment = false;
        line = line.slice(line.indexOf('-->') + 3);
      } else return;
    }
    line = line.replace(/<!--.*?-->/g, '');
    if (line.includes('<!--')) {
      inComment = true;
      line = line.slice(0, line.indexOf('<!--'));
    }
    if (/^\s*(```|~~~)/.test(line)) {
      flushBlock();
      fence = !fence;
      return;
    }
    if (fence && !/^\s*(Feature|Scenario|Given|When|Then|And|But)\b/.test(line)) return;
    const h = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (h) {
      flushBlock();
      flushScenario();
      tableHead = null;
      heading = stripInline(h[2]);
      if (h[1].length === 1 && !title) title = heading;
      if (h[1].length <= 3) {
        skip = SKIP_HEADING.test(heading) && !/acceptance|requirement/i.test(heading);
        reqSection = !skip && REQ_HEADING.test(heading);
      } else if (SKIP_HEADING.test(heading)) skip = true;
      return;
    }
    const g = /^\s*(?:[-*]\s+)?(Scenario(?: Outline)?|Example):\s*(.+)$/.exec(line);
    if (g) {
      flushBlock();
      flushScenario();
      if (!skip) scenario = { text: stripInline(g[2]), line: n, steps: [] };
      return;
    }
    const step = /^\s*(?:[-*]\s+)?(Given|When|Then|And|But)\s+(.+)$/.exec(line);
    if (step && scenario) {
      scenario.steps.push(`${step[1]} ${stripInline(step[2])}`);
      return;
    }
    if (/^\s*Feature:\s*(.+)$/.test(line)) {
      if (!title) title = stripInline(line.replace(/^\s*Feature:\s*/, ''));
      return;
    }
    if (!line.trim()) {
      flushBlock();
      if (scenario && scenario.steps.length) flushScenario();
      return;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      flushBlock();
      flushScenario();
      const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) return;
      if (!tableHead) {
        tableHead = cells.map((c) => stripInline(c).toLowerCase());
        return;
      }
      const idCol = tableHead.findIndex((c) => /^(id|ref|#|key)$/.test(c));
      const textCol = tableHead.findIndex((c) => /requirement|description|criteri|behaviou?r|rule|statement|story/.test(c));
      if (textCol >= 0 && !skip) {
        const id = idCol >= 0 && ID_RE.test(cells[idCol] ?? '') ? stripInline(cells[idCol]) : '';
        push(`${id ? `${id}: ` : ''}${cells[textCol] ?? ''}`, n, true, 'table');
      }
      return;
    }
    tableHead = null;
    const li = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (li) {
      flushBlock();
      block = { raw: li[2], line: n, list: true };
      return;
    }
    if (block) {
      block.raw += ` ${line.trim()}`;
      return;
    }
    // Paragraph text: split into sentences, each may be a requirement.
    if (/^\s{0,3}>/.test(line)) return;
    const t = line.trim();
    if (LEAD_ID_RE.test(t) && ID_RE.test(t.slice(0, 16))) {
      block = { raw: t, line: n, list: false };
      return;
    }
    for (const sentence of t.split(/(?<=[.!?])\s+(?=[A-Z])/)) push(sentence, n, false);
  });
  flushBlock();
  flushScenario();

  // IDs: keep explicit ones, number the rest; acceptance scenarios get AC-n.
  const used = new Set(reqs.filter((r) => r.id).map((r) => r.id));
  let rn = 0;
  let an = 0;
  for (const r of reqs) {
    if (r.id) continue;
    let id;
    do {
      id = r.kind === 'scenario' ? `AC-${++an}` : `R-${String(++rn).padStart(2, '0')}`;
    } while (used.has(id));
    used.add(id);
    r.id = id;
  }
  // Duplicate explicit IDs: suffix the later ones so every row stays addressable.
  const seen = new Map();
  for (const r of reqs) {
    const k = seen.get(r.id) ?? 0;
    seen.set(r.id, k + 1);
    if (k) r.id = `${r.id}.${k + 1}`;
  }
  return { title: title || 'Untitled spec', requirements: reqs };
}
