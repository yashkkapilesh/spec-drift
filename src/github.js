// Optional GitHub adapter (stdlib fetch, HTTPS only, timeouts). Used only when asked:
// `--github owner/repo#123` to fetch a PR, or `--comment` inside GitHub Actions to post the report.
// The token comes from GITHUB_TOKEN and is never logged or written.
import { readFileSync } from 'node:fs';
import { MAX_DIFF_BYTES, MAX_SPEC_BYTES } from './util.js';

export const COMMENT_MARKER = '<!-- spec-drift:report -->';

/**
 * @typedef {object} PullRequest
 * @property {string} repo      owner/name
 * @property {number} number
 * @property {string} title
 * @property {string} body
 * @property {string} diff
 * @property {string} commits   commit messages, separated by "----"
 * @property {string} headSha
 */

/**
 * Parse "owner/repo#123" or a PR URL.
 * @param {string} ref
 * @returns {{repo: string, number: number}}
 */
export function parsePrRef(ref) {
  const m = /^(?:https:\/\/github\.com\/)?([\w.-]+\/[\w.-]+?)(?:#|\/pull\/)(\d+)\/?$/.exec(String(ref).trim());
  if (!m) throw new Error(`Not a pull request reference (expected owner/repo#123): ${ref}`);
  return { repo: m[1], number: Number(m[2]) };
}

/** @param {Record<string, string|undefined>} env */
export function apiBase(env = process.env) {
  const base = (env.GITHUB_API_URL || 'https://api.github.com').replace(/\/+$/, '');
  if (!base.startsWith('https://')) throw new Error(`Refusing non-HTTPS GitHub API URL: ${base}`);
  return base;
}

/**
 * @param {string} url
 * @param {{token?: string, accept?: string, method?: string, body?: unknown, fetchImpl?: typeof fetch, limit?: number}} o
 */
async function request(url, o) {
  /** @type {Record<string,string>} */ const headers = { accept: o.accept ?? 'application/vnd.github+json', 'user-agent': 'spec-drift', 'x-github-api-version': '2022-11-28' };
  if (o.token) headers.authorization = `Bearer ${o.token}`;
  if (o.body !== undefined) headers['content-type'] = 'application/json';
  const res = await (o.fetchImpl ?? fetch)(url, { method: o.method ?? 'GET', headers, body: o.body === undefined ? undefined : JSON.stringify(o.body), signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`GitHub API ${o.method ?? 'GET'} ${url.replace(/^https:\/\/[^/]+/, '')} failed: HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > (o.limit ?? MAX_SPEC_BYTES)) throw new Error('GitHub API response is too large');
  return text;
}

/**
 * Fetch a pull request's title, body, diff and commit messages.
 * @param {{repo: string, number: number, token?: string, fetchImpl?: typeof fetch, env?: Record<string,string|undefined>}} o
 * @returns {Promise<PullRequest>}
 */
export async function fetchPullRequest(o) {
  const base = `${apiBase(o.env)}/repos/${o.repo}/pulls/${o.number}`;
  const pr = JSON.parse(await request(base, o));
  const diff = await request(base, { ...o, accept: 'application/vnd.github.diff', limit: MAX_DIFF_BYTES });
  const commits = JSON.parse(await request(`${base}/commits?per_page=100`, o));
  return {
    repo: o.repo,
    number: o.number,
    title: String(pr.title ?? ''),
    body: String(pr.body ?? ''),
    diff,
    commits: (Array.isArray(commits) ? commits : []).map((c) => String(c?.commit?.message ?? '')).join('\n----\n'),
    headSha: String(pr.head?.sha ?? ''),
  };
}

/**
 * The pull request in a GitHub Actions event payload, if any.
 * @param {Record<string, string|undefined>} env
 * @returns {{repo: string, number: number, title: string, body: string}|null}
 */
export function prFromEvent(env = process.env) {
  if (!env.GITHUB_EVENT_PATH) return null;
  try {
    const ev = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
    const pr = ev.pull_request;
    if (!pr) return null;
    return { repo: String(env.GITHUB_REPOSITORY ?? ev.repository?.full_name ?? ''), number: Number(pr.number), title: String(pr.title ?? ''), body: String(pr.body ?? '') };
  } catch {
    return null;
  }
}

/**
 * Create or update the single spec-drift comment on a PR (found by its hidden marker).
 * @param {{repo: string, number: number, body: string, token: string, fetchImpl?: typeof fetch, env?: Record<string,string|undefined>}} o
 * @returns {Promise<'created'|'updated'>}
 */
export async function upsertComment(o) {
  const base = `${apiBase(o.env)}/repos/${o.repo}/issues`;
  const body = o.body.includes(COMMENT_MARKER) ? o.body : `${COMMENT_MARKER}\n${o.body}`;
  const list = JSON.parse(await request(`${base}/${o.number}/comments?per_page=100`, o));
  const mine = (Array.isArray(list) ? list : []).find((c) => typeof c?.body === 'string' && c.body.includes(COMMENT_MARKER));
  if (mine) {
    await request(`${base}/comments/${mine.id}`, { ...o, method: 'PATCH', body: { body } });
    return 'updated';
  }
  await request(`${base}/${o.number}/comments`, { ...o, method: 'POST', body: { body } });
  return 'created';
}
