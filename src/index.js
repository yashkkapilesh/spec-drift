// Library entry point.
export { inspect, DEFAULT_THRESHOLD } from './inspect.js';
export { parseSpec } from './spec.js';
export { parseDiff } from './diff.js';
export { findSpec, claimedIds, specRefs } from './discover.js';
export { quantities, constantOn } from './numbers.js';
export { toTerminal, toMarkdown, toJson, toHtml, toSarif, toSvg, badge } from './report/index.js';
export { finding } from './report/finding.js';
export { VERSION } from './version.js';
