// Tokenising prose and code into comparable terms. Deterministic, dependency-free.

/** Words that carry no meaning for mapping prose to code. */
const STOP = new Set(
  (
    'a an the and or but of to in on for with by from at as is are was were be been being it its this that these those ' +
    'will shall must should can could may might would able allow allows allowed user users system when whenever if then ' +
    'while where which who whom what so than into via per each any all not no nor only also just there their they them ' +
    'we our you your he she his her has have had do does did done get gets set use used using make makes new same other ' +
    'such some more most less least many much very one two three first second show shows see sees time after before within given'
  ).split(' '),
);

/** Code keywords and noise identifiers. */
const CODE_STOP = new Set(
  (
    'const let var function return import export from default async await class extends implements interface type enum ' +
    'public private protected static final readonly void null undefined true false none self this super def elif else ' +
    'try catch finally throw throws raise except pass yield lambda new delete typeof instanceof require module exports ' +
    'string number boolean int float bool str dict list any object array promise err error res req ctx args opts data ' +
    'value values item items result results tmp val obj fn cb id ids len length index key keys props state console log ' +
    'test tests spec describe expect toBe toEqual assert should beforeEach afterEach mock jest vitest'
  )
    .toLowerCase()
    .split(' '),
);

/** Small built-in synonym table: each key is folded into its canonical stem. */
const SYNONYMS = /** @type {Record<string,string>} */ ({
  ttl: 'expir',
  expiry: 'expir',
  expire: 'expir',
  expires: 'expir',
  expired: 'expir',
  expiration: 'expir',
  remove: 'delet',
  revoke: 'revok',
  revoked: 'revok',
  cancel: 'revok',
  mail: 'email',
  emails: 'email',
  notify: 'notif',
  notification: 'notif',
  notifications: 'notif',
  max: 'limit',
  maximum: 'limit',
  cap: 'limit',
  pwd: 'password',
  passwd: 'password',
  qty: 'quantit',
  invitation: 'invit',
  invitations: 'invit',
  invitee: 'invit',
  invitees: 'invit',
  inviter: 'invit',
  pagination: 'pag',
  paginate: 'pag',
  perpage: 'pag',
  pagesize: 'pag',
  repo: 'repositor',
  cfg: 'config',
  auth: 'authentic',
  login: 'sign',
  signin: 'sign',
});

/**
 * Tiny suffix stemmer (good enough for overlap, not linguistics).
 * @param {string} w lowercase word
 */
export function stem(w) {
  if (SYNONYMS[w]) return SYNONYMS[w];
  let s = w;
  if (s.length > 4) s = s.replace(/ies$/, 'y');
  s = s.replace(/(?<=[a-z]{3})(ations?|ings?|ed|es|s|ment|ly)$/, '');
  s = s.replace(/(?<=[a-z]{3})[ey]$/, '');
  return SYNONYMS[s] ?? s;
}

/**
 * Split a code identifier or path into lowercase words:
 * `INVITE_TTL_DAYS` → invite ttl days, `resendInvite` → resend invite, `src/invites/api.ts` → src invites api ts.
 * @param {string} s
 */
export function splitIdent(s) {
  return String(s)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * Meaningful stems in prose (requirements, PR text).
 * @param {string} text
 * @returns {string[]}
 */
export function proseTerms(text) {
  return splitIdent(text)
    .filter((w) => w.length > 2 && !STOP.has(w) && !/^\d/.test(w))
    .map(stem)
    .filter((w) => w.length > 1);
}

/**
 * Meaningful stems in code (identifiers split, keywords removed). String literals count as prose.
 * @param {string} text
 * @returns {string[]}
 */
export function codeTerms(text) {
  return splitIdent(text)
    .filter((w) => w.length > 2 && !STOP.has(w) && !CODE_STOP.has(w) && !/^\d/.test(w))
    .map(stem)
    .filter((w) => w.length > 1);
}

/** Path segments that say nothing about behaviour. */
const PATH_STOP = new Set(['src', 'lib', 'app', 'apps', 'packages', 'pkg', 'internal', 'index', 'main', 'js', 'ts', 'tsx', 'jsx', 'mjs', 'cjs', 'py', 'go', 'rb', 'java', 'kt', 'rs', 'php', 'cs', 'test', 'tests', 'spec', 'specs', 'util', 'utils', 'helpers', 'common', 'core', 'server', 'client', 'web']);

/**
 * Stems in a file path.
 * @param {string} path
 */
export function pathTerms(path) {
  return splitIdent(path)
    .filter((w) => w.length > 2 && !PATH_STOP.has(w) && !STOP.has(w))
    .map(stem);
}
