#!/usr/bin/env node
// Regenerates the committed example outputs. `npm run examples`
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runCheck, parseArgs } from '../src/cli.js';
import { toMarkdown, toJson, toHtml, toSarif, toSvg, toTerminal } from '../src/report/index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** The example runs, as CLI arguments relative to the repo root. */
export const RUNS = [
  { dir: 'examples/team-invites', args: ['--root', 'examples/team-invites', '--diff', 'examples/team-invites/pr.diff', '--pr', 'examples/team-invites/pr.md', '--label', 'PR #142'] },
  { dir: 'examples/checkout-coupons', args: ['--root', 'examples/checkout-coupons', '--diff', 'examples/checkout-coupons/changes.diff', '--commits', 'examples/checkout-coupons/commits.txt', '--label', 'main..coupons'] },
];

/**
 * @param {{write?: boolean}} [o]
 * @returns {Promise<{path: string, content: string}[]>}
 */
export async function buildExamples(o = {}) {
  process.env.SPEC_DRIFT_DATE = '2026-12-05';
  /** @type {{path: string, content: string}[]} */ const out = [];
  for (const run of RUNS) {
    const env = { ...process.env, GITHUB_EVENT_PATH: undefined };
    const { report } = await runCheck(parseArgs(run.args), { out: () => {}, err: () => {}, env, cwd: ROOT });
    const d = `${run.dir}/output`;
    out.push({ path: `${d}/report.html`, content: toHtml(report) });
    out.push({ path: `${d}/report.md`, content: toMarkdown(report) });
    out.push({ path: `${d}/report.json`, content: JSON.stringify(toJson(report), null, 2) + '\n' });
    out.push({ path: `${d}/report.sarif`, content: JSON.stringify(toSarif(report), null, 2) + '\n' });
    out.push({ path: `${d}/card.svg`, content: toSvg(report) });
    out.push({ path: `${d}/terminal.txt`, content: toTerminal(report, { color: false }) + '\n' });
  }
  if (o.write) {
    for (const f of out) {
      mkdirSync(dirname(join(ROOT, f.path)), { recursive: true });
      writeFileSync(join(ROOT, f.path), f.content);
    }
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const files = await buildExamples({ write: true });
  process.stdout.write(`Wrote ${files.length} example files.\n`);
}
