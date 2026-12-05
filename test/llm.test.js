import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectProvider, assertSafeUrl, payloads, llmReview } from '../src/llm.js';
import { teamInvites } from './helpers.js';

test('provider detection from env vars, nothing without a key', () => {
  assert.equal(detectProvider({}), null);
  assert.equal(detectProvider({ ANTHROPIC_API_KEY: 'k' })?.name, 'anthropic');
  assert.equal(detectProvider({ OPENAI_API_KEY: 'k', OPENAI_BASE_URL: 'https://llm.example.com/v1' })?.url, 'https://llm.example.com/v1/chat/completions');
  assert.equal(detectProvider({ OLLAMA_HOST: 'localhost:11434' })?.url, 'http://localhost:11434/api/chat');
  assert.equal(detectProvider({ ANTHROPIC_API_KEY: 'k', SPEC_DRIFT_MODEL: 'm1' })?.model, 'm1');
});

test('remote endpoints must be HTTPS', () => {
  assert.throws(() => assertSafeUrl('http://llm.example.com/v1'));
  assert.doesNotThrow(() => assertSafeUrl('http://127.0.0.1:11434'));
});

test('payloads contain only the finding: requirement + code line, or the unmapped excerpt', () => {
  const p = payloads(teamInvites());
  assert.equal(p.length, 3);
  assert.match(p[0].prompt, /^Requirement INV-3: Invite links must expire after 14 days\.\nCode \(src\/invites\/config\.ts:2\): export const INVITE_TTL_DAYS = 7;/);
  assert.ok(!p.some((x) => /INV-12|Owners and Admins/.test(x.prompt)), 'other requirements are never sent');
});

test('review notes are added without changing statuses or the score', async () => {
  const r = teamInvites();
  const before = JSON.stringify(r.summary);
  /** @type {string[]} */ const sent = [];
  /** @type {typeof fetch} */
  const f = async (_u, init) => {
    sent.push(String(init?.body));
    return new Response(JSON.stringify({ content: [{ text: 'Looks intentional; update INV-3.' }] }), { status: 200 });
  };
  const res = await llmReview(r, { env: { ANTHROPIC_API_KEY: 'k' }, fetchImpl: f, log: () => {} });
  assert.equal(res.notes, 3);
  assert.equal(JSON.stringify(r.summary), before);
  assert.equal(r.llm?.[0].note, 'Looks intentional; update INV-3.');
  assert.ok(sent.every((b) => JSON.parse(b).temperature === 0));
});
