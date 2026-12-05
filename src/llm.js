// Optional, opt-in LLM review layer (BYOK). Never runs unless --llm is passed.
// It adds one plain-English note per finding. It never changes a status, a number or the score.
// Sent per finding, and nothing else:
//   contradicted: the requirement sentence, the code line that sets the value, and the old value if the diff shows it
//   unspecified:  the file path and up to 12 added lines of the unmapped code

/**
 * @typedef {object} Provider
 * @property {'anthropic'|'openai'|'ollama'} name
 * @property {string} model
 * @property {string} url
 * @property {Record<string,string>} headers
 */

const DEFAULT_MODELS = { anthropic: 'claude-sonnet-5-5', openai: 'gpt-4o-mini', ollama: 'llama3.1' };

/**
 * Pick a provider from environment variables. Keys are never logged or written.
 * @param {Record<string, string|undefined>} env
 * @returns {Provider|null}
 */
export function detectProvider(env = process.env) {
  const pick = (env.SPEC_DRIFT_LLM || '').toLowerCase();
  const model = env.SPEC_DRIFT_MODEL;
  if ((pick === 'anthropic' || !pick) && env.ANTHROPIC_API_KEY) {
    return { name: 'anthropic', model: model || DEFAULT_MODELS.anthropic, url: 'https://api.anthropic.com/v1/messages', headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' } };
  }
  if ((pick === 'openai' || !pick) && env.OPENAI_API_KEY) {
    const base = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
    assertSafeUrl(base);
    return { name: 'openai', model: model || DEFAULT_MODELS.openai, url: `${base}/chat/completions`, headers: { 'content-type': 'application/json', authorization: `Bearer ${env.OPENAI_API_KEY}` } };
  }
  if ((pick === 'ollama' || !pick) && env.OLLAMA_HOST) {
    const host = (/^https?:\/\//.test(env.OLLAMA_HOST) ? env.OLLAMA_HOST : `http://${env.OLLAMA_HOST}`).replace(/\/+$/, '');
    assertSafeUrl(host);
    return { name: 'ollama', model: model || DEFAULT_MODELS.ollama, url: `${host}/api/chat`, headers: { 'content-type': 'application/json' } };
  }
  return null;
}

/**
 * Remote providers must use HTTPS; plain HTTP only for localhost.
 * @param {string} url
 */
export function assertSafeUrl(url) {
  const u = new URL(url);
  const local = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) throw new Error(`Refusing non-HTTPS LLM endpoint: ${u.origin}`);
}

const SYSTEM =
  'You review one finding from a deterministic spec-vs-code check for a product manager. Reply with ONE plain sentence (max 40 words): ' +
  'say what the code does and what the PM should decide (update the spec, change the code, or write a follow-up spec). ' +
  'Do not invent facts beyond the text given. No markdown.';

/**
 * Exactly what is sent for each finding (also printed by --llm --dry-run).
 * @param {import('./inspect.js').Report} report
 * @returns {{target: string, prompt: string}[]}
 */
export function payloads(report) {
  /** @type {{target: string, prompt: string}[]} */ const out = [];
  for (const c of report.characteristics.filter((x) => x.status === 'contradicted')) {
    for (const m of c.measurements.filter((x) => !x.pass)) {
      out.push({ target: c.req.id, prompt: [`Requirement ${c.req.id}: ${c.req.text}`, `Code (${m.file}:${m.line}): ${m.source}`, m.previous ? `Value before this change: ${m.previous.expr}` : ''].filter(Boolean).join('\n') });
    }
  }
  for (const u of report.unspecified) {
    const lines = u.chunks.flatMap((ch) => ch.excerpt).slice(0, 12);
    out.push({ target: u.file, prompt: [`Changed file with no matching requirement: ${u.file}`, 'Added lines:', ...lines].join('\n') });
  }
  return out.slice(0, 20);
}

/**
 * @param {Provider} p
 * @param {string} user
 * @param {typeof fetch} fetchImpl
 */
async function call(p, user, fetchImpl) {
  /** @type {any} */ let body;
  if (p.name === 'anthropic') body = { model: p.model, max_tokens: 200, temperature: 0, system: SYSTEM, messages: [{ role: 'user', content: user }] };
  else if (p.name === 'openai') body = { model: p.model, temperature: 0, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }] };
  else body = { model: p.model, stream: false, options: { temperature: 0 }, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }] };
  const res = await fetchImpl(p.url, { method: 'POST', headers: p.headers, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${p.name} HTTP ${res.status}`);
  const data = /** @type {any} */ (await res.json());
  const text = p.name === 'anthropic' ? data?.content?.[0]?.text : p.name === 'openai' ? data?.choices?.[0]?.message?.content : data?.message?.content;
  return String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 400);
}

/**
 * Add unverified review notes to a report. Deterministic fields are never touched.
 * @param {import('./inspect.js').Report} report
 * @param {{env?: Record<string,string|undefined>, fetchImpl?: typeof fetch, log?: (s: string) => void}} [o]
 */
export async function llmReview(report, o = {}) {
  const log = o.log ?? ((s) => process.stderr.write(s + '\n'));
  const provider = detectProvider(o.env ?? process.env);
  if (!provider) {
    log('spec-drift: --llm given but no provider configured (set ANTHROPIC_API_KEY, OPENAI_API_KEY or OLLAMA_HOST). Continuing without review notes.');
    return { provider: null, notes: 0 };
  }
  const items = payloads(report);
  log(`spec-drift: --llm sending ${items.length} finding(s) to ${provider.name} (${provider.model}). Per finding: the requirement sentence and the one code line, or an unmapped file's path and up to 12 added lines. Nothing else.`);
  report.llm = [];
  for (const it of items) {
    try {
      const note = await call(provider, it.prompt, o.fetchImpl ?? fetch);
      if (note) report.llm.push({ target: it.target, note, provider: provider.name });
    } catch (e) {
      log(`spec-drift: LLM call failed for ${it.target}: ${/** @type {Error} */ (e).message}`);
    }
  }
  return { provider, notes: report.llm.length };
}
