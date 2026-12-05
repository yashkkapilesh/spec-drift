import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fetchPullRequest, upsertComment, parsePrRef, apiBase, prFromEvent, COMMENT_MARKER } from '../src/github.js';
import { read } from './helpers.js';

/**
 * Recorded-fixture fetch: maps "METHOD path" to a response body. Records every call.
 * @param {Record<string, unknown>} routes
 */
function fakeFetch(routes) {
  /** @type {{method: string, url: string, headers: Record<string,string>, body?: string}[]} */ const calls = [];
  /** @type {typeof fetch} */
  const f = async (url, init = {}) => {
    const method = init.method ?? 'GET';
    const u = new URL(String(url));
    const accept = /** @type {Record<string,string>} */ (init.headers).accept;
    calls.push({ method, url: String(url), headers: /** @type {any} */ (init.headers), body: /** @type {string} */ (init.body) });
    const key = `${method} ${u.pathname}${accept === 'application/vnd.github.diff' ? ' diff' : ''}`;
    if (!(key in routes)) return new Response('not found', { status: 404 });
    const v = routes[key];
    return new Response(typeof v === 'string' ? v : JSON.stringify(v), { status: 200 });
  };
  return { f, calls };
}

test('fetchPullRequest reads title, body, diff and commit messages', async () => {
  const { f, calls } = fakeFetch({
    'GET /repos/acme/app/pulls/142': { title: 'Team invites', body: read('examples/team-invites/pr.md'), head: { sha: 'abc' } },
    'GET /repos/acme/app/pulls/142 diff': read('examples/team-invites/pr.diff'),
    'GET /repos/acme/app/pulls/142/commits': [{ commit: { message: 'feat: invites\n\nSpec: docs/specs/team-invites.md' } }],
  });
  const pr = await fetchPullRequest({ repo: 'acme/app', number: 142, token: 't0k', fetchImpl: f, env: {} });
  assert.equal(pr.title, 'Team invites');
  assert.match(pr.diff, /^diff --git/);
  assert.match(pr.commits, /Spec: docs\/specs\/team-invites.md/);
  assert.equal(calls[0].headers.authorization, 'Bearer t0k');
  assert.ok(calls.every((c) => c.url.startsWith('https://api.github.com/')));
});

test('upsertComment creates once, then updates the same comment', async () => {
  const create = fakeFetch({ 'GET /repos/acme/app/issues/5/comments': [{ id: 1, body: 'lgtm' }], 'POST /repos/acme/app/issues/5/comments': { id: 2 } });
  assert.equal(await upsertComment({ repo: 'acme/app', number: 5, body: 'hello', token: 't', fetchImpl: create.f, env: {} }), 'created');
  assert.ok(JSON.parse(/** @type {string} */ (create.calls[1].body)).body.startsWith(COMMENT_MARKER));
  const update = fakeFetch({ 'GET /repos/acme/app/issues/5/comments': [{ id: 9, body: `${COMMENT_MARKER}\nold` }], 'PATCH /repos/acme/app/issues/comments/9': { id: 9 } });
  assert.equal(await upsertComment({ repo: 'acme/app', number: 5, body: 'new', token: 't', fetchImpl: update.f, env: {} }), 'updated');
});

test('API errors surface as plain messages without the token', async () => {
  const { f } = fakeFetch({});
  await assert.rejects(fetchPullRequest({ repo: 'a/b', number: 1, token: 'secret-token', fetchImpl: f, env: {} }), (e) => /HTTP 404/.test(e.message) && !e.message.includes('secret-token'));
});

test('PR references, HTTPS-only API base and event payloads', () => {
  assert.deepEqual(parsePrRef('acme/app#12'), { repo: 'acme/app', number: 12 });
  assert.deepEqual(parsePrRef('https://github.com/acme/app/pull/12'), { repo: 'acme/app', number: 12 });
  assert.throws(() => parsePrRef('nope'));
  assert.throws(() => apiBase({ GITHUB_API_URL: 'http://ghe.local/api/v3' }));
  const dir = mkdtempSync(join(tmpdir(), 'sd-'));
  writeFileSync(join(dir, 'e.json'), JSON.stringify({ pull_request: { number: 3, title: 'x', body: null } }));
  assert.deepEqual(prFromEvent({ GITHUB_EVENT_PATH: join(dir, 'e.json'), GITHUB_REPOSITORY: 'o/r' }), { repo: 'o/r', number: 3, title: 'x', body: '' });
  writeFileSync(join(dir, 'push.json'), JSON.stringify({ ref: 'refs/heads/main' }));
  assert.equal(prFromEvent({ GITHUB_EVENT_PATH: join(dir, 'push.json') }), null);
});
