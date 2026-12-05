# Contributing to spec-drift

Thanks for helping teams ship what they specified. Bug reports with a real (or anonymised) spec and diff are the most useful contribution: every false positive or missed mapping becomes a test.

## Dev setup

```bash
git clone https://github.com/yashkkapilesh/spec-drift && cd spec-drift
node --version            # >= 20
npm test                  # node --test, no dependencies to install
npm run lint              # syntax + safety checks (scripts/lint.js)
node bin/spec-drift.js demo
```

There are no runtime or dev dependencies. Please keep it that way. If you need a helper, write a small function.

## Project layout

| Path | What |
| --- | --- |
| `src/spec.js` | requirement extraction: ID bullets, modal and EARS sentences, tables, Gherkin |
| `src/diff.js` | unified diff parser |
| `src/terms.js` | stemming, stop words, synonyms, identifier splitting |
| `src/numbers.js` | quantities in prose, constants in code, units and tolerance |
| `src/map.js` | chunking, mapping signals (`scoreChunk`) and numeric measurement (`measure`) |
| `src/inspect.js` | statuses, unspecified files and the fidelity score |
| `src/discover.js` | finding the spec and the requirement IDs a PR description claims |
| `src/github.js`, `src/git.js` | GitHub API (HTTPS, injectable fetch) and local git (`execFileSync`, no shell) |
| `src/llm.js` | optional BYOK review notes |
| `src/report/` | terminal, Markdown, JSON, HTML, SARIF, SVG card and the inspection sheet drawing |
| `examples/` | example changes and **committed generated output** |

## Adding a mapping signal

Signals live in `scoreChunk` in `src/map.js`. Each one pushes `{ kind, weight, detail }`, and signals combine as `1 - Π(1 - weight)`, so a signal can only raise a score.

1. Keep the weight honest: a signal that is right on its own should be at or above the threshold (0.5). A hint should be well below it and should only fire on top of another signal (see `path` and `claimed`).
2. Write `detail` as words a PM can read: it shows up as evidence in every report.
3. Add a test in `test/map.test.js` that it fires, **and** one that it does not fire on unrelated code.
4. Add a row to the signals table in `README.md`.
5. Run `npm run examples`. If the example results change, check that they changed for the better and commit them (a test checks they are current).

## Adding a unit

- Prose units go in `UNITS` in `src/numbers.js` as `word: [canonical, dimension, factor to base]`.
- Constant-name suffixes go in `NAME_UNITS` (`_DAYS`, `_MS`). Only the last word of a name gives a unit.
- Add tests in `test/numbers.test.js` for the prose form, the constant form and a conversion.

## Adding a noise or test pattern

Files that never carry behaviour (lock files, build output, generated code) go in `NOISE_FILE` in `src/map.js`. Test file conventions go in `TEST_FILE`. Users can also ignore paths with `ignore` in `.spec-drift.json`, so only add patterns that are noise for everyone.

## Pull requests

- Keep PRs focused. Include tests. `npm run check` must pass.
- Mapping must stay deterministic: no network, no randomness, no dates (reports read `SPEC_DRIFT_DATE` in tests).
- Don't hand-edit the generated files in `examples/*/output`. Regenerate them with `npm run examples`.
- Use conventional commit messages (`feat:`, `fix:`, `docs:` …).
