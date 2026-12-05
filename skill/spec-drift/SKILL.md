---
name: spec-drift
description: Check whether a pull request, branch or diff built what its spec or PRD says. Reports requirements in tolerance, values out of tolerance (spec says 14 days, code says 7), changed code no requirement describes, untouched requirements and a spec fidelity score. Use when someone asks "did we build what we specified", "does this PR match the spec", "check my branch against the PRD", "spec drift", "spec fidelity", "which requirements does this PR cover", "is anything in this PR not in the spec", or wants a spec check before review or release.
---

# spec-drift: did we build what we specified?

spec-drift is a deterministic CLI. Run it first, then add your judgement on top. Never invent the
numbers, statuses or score it reports.

## 1. Run the CLI (deterministic)

Prefer the installed CLI. Otherwise use npx (zero dependencies, no API key):

```bash
npx -y spec-drift check --range origin/main...HEAD --format md              # current branch vs main
npx -y spec-drift check --spec docs/specs/feature.md --range main...HEAD    # name the spec explicitly
git diff main | npx -y spec-drift check --spec docs/specs/feature.md --diff -
npx -y spec-drift check --github owner/repo#123                              # a PR (needs GITHUB_TOKEN)
npx -y spec-drift reqs docs/specs/feature.md                                 # requirements it extracts
```

- Finding the spec: if there is no `Spec: path` commit trailer or link in the PR description, look for
  the spec yourself (`docs/specs/`, `specs/`, `*.feature`, a PRD named after the branch) and pass `--spec`.
  Ask the user if more than one spec fits.
- Add `--pr pr.md` with the PR description when you have it: requirement IDs it claims are checked.
- `--out DIR` writes the HTML inspection report, Markdown, JSON, SARIF and the share card.
- Gates for CI: `--fail-under PCT`, `--max-contradictions N`, `--max-unspecified N` (exit 1 = gate failed).
- Only use `--llm` if the user asks for it. It sends findings (requirement sentences and code lines) to their
  configured LLM provider. `--llm --dry-run` shows exactly what would be sent.

## 2. Write commentary (your judgement)

After the CLI output:

1. Lead with the finding and the score exactly as printed, e.g. "INV-3 is out of tolerance. Spec fidelity 77%."
2. Out of tolerance first. For each one, say which side is probably right and ask the question that
   decides it ("Was 7 days agreed in review? If so, update INV-3 in this PR."). Do not change code or spec
   to make them agree without asking.
3. Changed but not in the spec: read the listed chunks and say whether each is scope creep (split it into
   its own PR), a missing requirement (propose the sentence to add to the spec) or plumbing that is fine.
4. Not touched: only call these out if the PR description says the spec is fully implemented.
5. If a mapping looks wrong (a requirement marked in tolerance by unrelated code, or missed), say so and
   suggest the fix: name the requirement ID in a code comment or test name, or raise `--threshold`.

## Fallback (CLI unavailable)

If neither `spec-drift` nor `npx` can run, do the work by hand in the same shape:

- List the spec's requirements with their IDs (number them R-01… if they have none). Note every number
  with its unit and tolerance ("at most 50" is ≤ 50, "at least 12" is ≥ 12, a bare "14 days" is exactly 14).
- For each changed function, constant and test in the diff, find the requirement it implements.
- Report four lists: in tolerance (with file:line evidence), out of tolerance (spec value, code value,
  file:line, previous value), changed but not in the spec (file and function), not touched.
- Spec fidelity = in tolerance / (in tolerance + out of tolerance + unspecified files).
- Say clearly that the result was produced without the deterministic tool.
