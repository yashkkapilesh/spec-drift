// Bundled OFL fonts (subset WOFF2), embedded as data URIs so reports stay self-contained.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DIR = new URL('../assets/fonts/', import.meta.url);
/** @type {Map<string, string>} */ const cache = new Map();

/** @param {string} file */
function b64(file) {
  if (!cache.has(file)) cache.set(file, readFileSync(fileURLToPath(new URL(file, DIR))).toString('base64'));
  return /** @type {string} */ (cache.get(file));
}

export const SANS = '"Schibsted Grotesk", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

/**
 * @font-face rules for the bundled fonts.
 * @param {{mono?: boolean}} [o]
 */
export function fontFaces(o = {}) {
  const sans = `@font-face{font-family:"Schibsted Grotesk";font-style:normal;font-weight:400 900;font-display:swap;src:url(data:font/woff2;base64,${b64('schibsted-grotesk.woff2')}) format("woff2")}`;
  if (o.mono === false) return sans;
  return `${sans}@font-face{font-family:"JetBrains Mono";font-style:normal;font-weight:400 700;font-display:swap;src:url(data:font/woff2;base64,${b64('jetbrains-mono.woff2')}) format("woff2")}`;
}
