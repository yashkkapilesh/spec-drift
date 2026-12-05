#!/usr/bin/env node
import { main } from '../src/cli.js';

// A closed pipe (spec-drift ... | head) is not an error.
process.stdout.on('error', (e) => {
  if (/** @type {NodeJS.ErrnoException} */ (e).code === 'EPIPE') process.exit(process.exitCode ?? 0);
  throw e;
});

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (e) => {
    process.stderr.write(`spec-drift: ${e?.message ?? e}\n`);
    process.exitCode = 2;
  },
);
