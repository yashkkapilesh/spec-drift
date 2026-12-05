// Text measuring, wrapping and truncation for SVG output (no layout engine available).
// Widths are conservative estimates for Schibsted Grotesk, in em, so text never overflows.

const NARROW = new Set([...'iIljtf.,;:!|\'"()[]{} ']);
const SEMI = new Set([...'rs-/1']);
const WIDE = new Set([...'mwMW@%']);

/**
 * Estimated advance width of a string in px.
 * @param {string} text
 * @param {number} size     font size in px
 * @param {number} [weight] 400..900; heavier weights are a little wider
 * @returns {number}
 */
export function textWidth(text, size, weight = 400) {
  let em = 0;
  for (const ch of String(text)) {
    if (ch === ' ') em += 0.26;
    else if (NARROW.has(ch)) em += 0.3;
    else if (SEMI.has(ch)) em += 0.45;
    else if (WIDE.has(ch)) em += 0.86;
    else if (/[A-Z]/.test(ch)) em += 0.66;
    else if (/[0-9]/.test(ch)) em += 0.6;
    else em += 0.56;
  }
  return em * size * (1 + Math.max(0, weight - 400) / 5000);
}

/**
 * Cut text to fit maxWidth, adding an ellipsis when it was shortened.
 * @param {string} text
 * @param {number} maxWidth
 * @param {number} size
 * @param {number} [weight]
 * @returns {string}
 */
export function truncate(text, maxWidth, size, weight = 400) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (textWidth(t, size, weight) <= maxWidth) return t;
  const chars = [...t];
  while (chars.length && textWidth(chars.join('') + '…', size, weight) > maxWidth) chars.pop();
  return chars.join('').replace(/[\s,.;:–-]+$/, '') + '…';
}

/**
 * Greedy word wrap into at most maxLines lines; the last line is truncated with an ellipsis.
 * @param {string} text
 * @param {number} maxWidth
 * @param {number} size
 * @param {number} [weight]
 * @param {number} [maxLines]
 * @returns {{lines: string[], overflow: boolean}}
 */
export function wrap(text, maxWidth, size, weight = 400, maxLines = 2) {
  const words = String(text ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  /** @type {string[]} */ const lines = [];
  let cur = '';
  let i = 0;
  for (; i < words.length; i++) {
    const next = cur ? `${cur} ${words[i]}` : words[i];
    if (textWidth(next, size, weight) <= maxWidth || !cur) {
      cur = next;
      continue;
    }
    lines.push(cur);
    cur = words[i];
    if (lines.length === maxLines) break;
  }
  const overflow = lines.length === maxLines;
  if (!overflow && cur) lines.push(cur);
  // The remaining words never fit on the last line, so truncate() always adds the ellipsis.
  if (overflow) lines[maxLines - 1] = truncate(`${lines[maxLines - 1]} ${words.slice(i).join(' ')}`, maxWidth, size, weight);
  return { lines: lines.map((l) => truncate(l, maxWidth, size, weight)), overflow };
}

/**
 * Largest font size (stepping down from max to min) at which text fits in maxLines.
 * Below min, the text is wrapped at min and truncated.
 * @param {string} text
 * @param {{maxWidth: number, max: number, min: number, weight?: number, maxLines?: number, step?: number}} o
 * @returns {{size: number, lines: string[]}}
 */
export function fit(text, o) {
  const weight = o.weight ?? 800;
  const maxLines = o.maxLines ?? 2;
  for (let size = o.max; size >= o.min; size -= o.step ?? 2) {
    const w = wrap(text, o.maxWidth, size, weight, maxLines);
    if (!w.overflow && w.lines.every((l) => !l.endsWith('…'))) return { size, lines: w.lines };
  }
  return { size: o.min, lines: wrap(text, o.maxWidth, o.min, weight, maxLines).lines };
}
