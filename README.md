# spec-drift

Did we build what we specified? spec-drift inspects a pull request against its spec and tells product managers and engineering managers which requirements were built as written, which values drifted out of tolerance, and which changes no requirement describes.

![spec-drift share card: INV-3 is out of tolerance, spec fidelity 77%](examples/team-invites/output/card.svg)

[![CI](https://github.com/yashkkapilesh/spec-drift/actions/workflows/ci.yml/badge.svg)](https://github.com/yashkkapilesh/spec-drift/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
![Node >= 20](https://img.shields.io/badge/node-%3E%3D20-339933)
![zero dependencies](https://img.shields.io/badge/dependencies-0-success)

The HTML report is drawn as a machinist's inspection sheet. Each requirement is a dimension on the drawing: numbers get a gauge with a tolerance band and a pointer for the measured value, behaviours get a go / no-go gauge, and code the drawing does not describe is hatched ([open the example](examples/team-invites/output/report.html)).

![spec-drift HTML inspection report for PR #142](docs/report.png)

## What's New

- **v0.1.0** (2026-12-05): first release. Spec discovery (flag, PR link, `Spec:` trailer), requirement extraction from Markdown specs, PRDs and Gherkin, deterministic hunk-to-requirement mapping, numeric tolerance checks ("spec says 14 days, code says 7"), a spec fidelity score, a PR comment that updates in place, terminal, Markdown, JSON, HTML, SARIF, an SVG share card, a badge, a GitHub Action and an Agent Skill.

## Why

A spec is reviewed once, then the code moves on without it. A TTL gets shortened during review, a feature picks up an extra behaviour nobody wrote down, and three requirements quietly never ship. Nobody finds out until a customer does.

spec-drift reads the change (a PR, a commit range or a diff file), finds the spec it implements and reports four things:

1. **In tolerance**: requirements the change implements, with the evidence (identifier, route, UI text, term overlap, test name).
2. **Out of tolerance**: requirements the change contradicts, mostly numbers. `INVITE_TTL_DAYS = 7` against "Invite links must expire after 14 days" is a reject, with the line, the previous value and a fix.
3. **Changed but not in the spec**: changed code that no requirement describes. Either the spec is missing something or the PR is doing two things.
4. **Not touched**: requirements the change does not reach. Reported, but not counted unless you ask (`--expect-all`), because most PRs implement part of a spec.

## Quickstart

```bash
# no install, no API key: inspect the bundled example PR against its spec
npx spec-drift demo

# your own change
npx spec-drift check --range origin/main...HEAD                 # spec found from a "Spec:" trailer
npx spec-drift check --spec docs/specs/invites.md --diff pr.diff
git diff main | npx spec-drift check --spec docs/specs/invites.md --diff -
GITHUB_TOKEN=... npx spec-drift check --github owner/repo#142   # fetch the PR and its description
npx spec-drift reqs docs/specs/invites.md                       # what requirements does it see?
```

From source:

```bash
git clone https://github.com/yashkkapilesh/spec-drift && cd spec-drift
node bin/spec-drift.js demo           # zero dependencies, so no npm install needed
npm test                              # 72 tests, node --test
```

Keyless demo that also writes every artifact (HTML, Markdown, JSON, SARIF, share card):

```bash
npx spec-drift demo --out ./demo-out
```

## Sample output

Real output of `npx spec-drift demo` on [`examples/team-invites/`](examples/team-invites): a fictional PR #142 ([diff](examples/team-invites/pr.diff), [description](examples/team-invites/pr.md)) against the [Team invites spec](examples/team-invites/docs/specs/team-invites.md). The spec is found through the link in the PR description.

```text
spec-drift  Team invites
PR #142 against docs/specs/team-invites.md (link in PR description)

INV-3 is out of tolerance
Spec fidelity 77%. 10 in tolerance, 1 out of tolerance, 2 unspecified files, 5
untouched.

  No. ID       Requirement                            Gauge        Result
    1 INV-1    Admins must be able to invite teamma…  go           accept
    2 INV-2    An admin can send at most 50 invites…  ━━━━━●─────  accept
               nominal ≤ 50 invites, measured 50 invites
    3 INV-3    Invite links must expire after 14 da…  ───●─┼─────  reject
               nominal 14 days, measured 7 days
    4 INV-4    Invite emails shall include the work…  go           accept
    5 INV-5    When an invite email bounces, the sy…  go           accept
    6 INV-6    Admins can resend a pending invite;…   go           accept
    7 INV-7    Admins can revoke a pending invite w…  go           accept
    8 INV-8    The pending list shall show at most…   ━━━━●┼─────  accept
               nominal ≤ 25 invites, measured 20 invites
    9 INV-9    When an invitee accepts, the system…   go           accept
   10 INV-10   If the invite link has expired, the…   ·            not inspected
   11 INV-11   Invitees must set a password of at l…  ─────●━━━━━  accept
               nominal ≥ 12 characters, measured 12 characters
   12 INV-12   Only Owners and Admins can change a…   ·            not inspected
   13 INV-13   Invited Viewers shall not count towa…  ·            not inspected
   14 INV-14   The create-invite endpoint shall res…  ━━━━━┼─────  not inspected
   15 INV-15   Invite tokens shall contain at least…  ─────●━━━━━  accept
               nominal ≥ 32 bytes, measured 32 bytes
   16 AC-1     Expired invite link: Given an invite…  ·            not inspected

Out of tolerance  1

  INV-3   Invite links must expire after 14 days.
          spec  14 days         docs/specs/team-invites.md:16
          code  7 days          src/invites/config.ts:2  (was 14 days)
          Fix: Set INVITE_TTL_DAYS back to 14 days, or, if 7 days is the new
          decision, update INV-3 in the spec in this PR so the two agree.

Changed but not in the spec  2

  U1  src/invites/domain-allowlist.ts  new file, 6 lines
      autoJoinByDomain  L4-10
  U2  src/analytics/track.ts  new file, 4 lines
      trackInviteSent  L3-6
      trackInviteAccepted  L7-9

Not touched  5   INV-10, INV-12, INV-13, INV-14, AC-1: not counted; add
                 --expect-all to count them.
```

The same run as a PR comment: [`report.md`](examples/team-invites/output/report.md). Every artifact is committed in [`examples/team-invites/output/`](examples/team-invites/output): [HTML](examples/team-invites/output/report.html), [JSON](examples/team-invites/output/report.json), [SARIF](examples/team-invites/output/report.sarif) and the [share card](examples/team-invites/output/card.svg). [`examples/checkout-coupons/`](examples/checkout-coupons) shows a Python change against a Gherkin `.feature` spec, found through a `Spec:` commit trailer (100%, 5 of 5 in tolerance).

## Why not ChatPRD / Copilot review / "just ask the agent"?

ChatPRD and similar tools help you write the spec. Copilot and CodeRabbit review the code against general good practice. Neither checks the code against the spec your team agreed on. You can paste both into an LLM, but you get a different answer each time, no line numbers and no score you can gate on. spec-drift is deterministic: the same PR and spec always give the same statuses, the same evidence and the same score. It runs locally with zero dependencies and no API key, and it is cheap enough to run on every PR. An LLM review layer is optional, labelled, and never changes a status or the score.

## How it works

1. **Find the spec**: `--spec`, else a `Spec: path` trailer in the commits, a link or path to a `.md` / `.feature` file in the PR description, the `spec` key in `.spec-drift.json`, or a single spec file changed in the diff. The report says where it found it.
2. **Extract requirements**: ID-led bullets (`INV-3:`, `**FR-12**`), sentences with must / shall / should / can, EARS (`When …, the system shall …`), requirement tables, requirement headings and Gherkin scenarios. Non-goals, problem statements and open questions are skipped. Numbers are read with their units and their tolerance: "at most 50 invites" is `≤ 50`, "at least 12 characters" is `≥ 12`, "within 300 ms" is `≤ 300 ms`, a bare "14 days" is exactly 14.
3. **Chunk the diff**: changed lines are grouped per file and split at top-level declarations and test cases, so one hunk that touches two functions becomes two chunks. Lock files, docs, build output and the spec itself are ignored.
4. **Map chunks to requirements**: each chunk is scored against each requirement with independent signals, combined as `1 - Π(1 - w)`. A chunk counts for a requirement at a score of 0.5 or more (`--threshold`).

| Signal | Weight | Fires when |
| --- | ---: | --- |
| Requirement ID | 0.95 | the code or test names the ID (`// INV-6`, `it('INV-6 …')`) |
| Identifier, route or UI text | 0.8 | `resendInvite`, `DELETE /api/invites/:id` or `"Invite expired"` appear in both |
| Constant | 0.85 | a changed constant measures a number in the requirement (step 5) |
| Term overlap | up to ~0.9 | IDF-weighted overlap of stemmed terms, normalised by the requirement's five most distinctive terms |
| Name | up to 0.35 | the function or test name shares terms, only on top of real term overlap |
| Path | 0.12 | the file path shares terms (`src/invites/…`) |
| Claimed | 0.1 | the PR description names the requirement ID |

5. **Measure numbers**: changed constants (`INVITE_TTL_DAYS = 7`, `timedelta(days=7)`, `ttl: '7d'`, `60 * 60 * 24`) are evaluated with a small arithmetic parser (no `eval`), given a unit from the last word of the name (`_DAYS`, `_MS`, `_BYTES`; `PER_DAY` is a rate, not a unit) and matched to the requirement quantity that shares the most distinctive terms. Units convert within a dimension (hours to days, KB to bytes). A value outside the requirement's tolerance makes the requirement **out of tolerance**, and the old value from the diff is shown as "was 14 days".
6. **Score**:

```text
spec fidelity = in tolerance / (in tolerance + out of tolerance + unspecified files [+ not touched with --expect-all])
```

Not-touched requirements are reported but not counted by default. Fidelity is "n/a" when the change touches nothing in the spec.

## Usage

```text
spec-drift check [--spec FILE] (--diff FILE | --range A..B | --github owner/repo#N)
                 [--pr FILE] [--commits FILE] [--root DIR] [--label TEXT]
                 [--format terminal|md|json|html|sarif] [-o FILE] [--out DIR] [--card FILE] [--badge]
                 [--comment] [--fail-under PCT] [--max-contradictions N] [--max-unspecified N]
                 [--expect-all] [--threshold X] [--llm [--dry-run]] [--config FILE] [--verbose]
spec-drift reqs <spec>          # list the requirements spec-drift extracts
spec-drift demo [--out DIR]     # keyless demo on the bundled example PR
```

Exit codes: `0` ok · `1` a gate failed (`--fail-under`, `--max-contradictions`, `--max-unspecified`) · `2` usage or input error.

Share card and badge:

```bash
npx spec-drift check --range main...HEAD --card card.svg --badge
# Badge: ![spec fidelity](https://img.shields.io/badge/spec%20fidelity-77%25-red)
```

## GitHub Action

Inspect every PR, post the report as one comment that updates in place, and upload findings to code scanning:

```yaml
# .github/workflows/spec-drift.yml
name: Spec drift
on:
  pull_request:
permissions:
  contents: read
  pull-requests: write     # to post the report as one PR comment
  security-events: write   # only needed for the SARIF upload
jobs:
  spec-drift:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2
        with:
          fetch-depth: 0
      - uses: yashkkapilesh/spec-drift@v0.1.0
        with:
          max-contradictions: '0'
          sarif: spec-drift.sarif
      - uses: github/codeql-action/upload-sarif@ff0a06e83cb2de871e5a09832bc6a81e7276941f # v3.28.18
        if: always()
        with:
          sarif_file: spec-drift.sarif
```

Inputs: `spec`, `base`, `fail-under`, `max-contradictions`, `max-unspecified`, `expect-all`, `comment`, `sarif`, `token`. Output: `fidelity`. The report is also added to the job summary. Link the spec in the PR description (`Spec: docs/specs/invites.md`) or set `spec`. See [`action.yml`](action.yml) and [`examples/github-workflow.yml`](examples/github-workflow.yml).

## Install for your agent harness

**Claude Code (Agent Skill)**: copy the skill folder:

```bash
mkdir -p ~/.claude/skills && cp -r skill/spec-drift ~/.claude/skills/
```

Then ask: *"did this PR build what the spec says?"* or *"check my branch against docs/specs/invites.md"*. The skill runs the CLI (deterministic), then writes commentary.

**Codex, Cursor, Gemini CLI**: point the tool at the same [`skill/spec-drift/SKILL.md`](skill/spec-drift/SKILL.md) (for example, reference it from `AGENTS.md`, `.cursor/rules` or `GEMINI.md`).

## Privacy

- **Local-first**: parsing, mapping, measuring, scoring and every report run on your machine. No telemetry, no login, and no network calls by default.
- **GitHub**: only `--github` (reads the PR, its diff and commits) and `--comment` (posts one comment) call the GitHub API, with `GITHUB_TOKEN` from the environment. In the Action, the token is used only for the comment.
- **Optional LLM (`--llm`, BYOK)**: off unless you pass `--llm` *and* set a key. At most 20 findings are sent. For an out-of-tolerance requirement the request contains the requirement sentence, the code line and the previous value. For an unspecified file it contains the file path and up to 12 changed lines. Nothing else from the spec or the diff is sent. `--llm --dry-run` prints the exact payloads instead of sending them. Replies are shown as *Review notes (LLM, unverified)* and never change a status or the score.
- API keys are read from env vars only and are never written to disk or logs. Remote endpoints must be HTTPS, and requests time out after 30 seconds. Inputs are capped (spec 2 MB, diff 8 MB), and all user text is escaped in HTML and SVG output. The HTML report has a strict CSP and no scripts.

## Configuration

Optional `.spec-drift.json` in the working directory (or `--config file`):

```json
{
  "spec": "docs/specs/team-invites.md",
  "threshold": 0.5,
  "ignore": ["src/generated/**", "**/*.snap"],
  "expectAll": false,
  "failUnder": 80
}
```

Environment variables:

| Variable | Purpose |
| --- | --- |
| `GITHUB_TOKEN` | `--github` and `--comment` |
| `GITHUB_API_URL` | GitHub Enterprise API base (HTTPS) |
| `ANTHROPIC_API_KEY` | Anthropic (default LLM provider) |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL` | OpenAI or any OpenAI-compatible endpoint |
| `OLLAMA_HOST` | local Ollama (e.g. `localhost:11434`) |
| `SPEC_DRIFT_LLM` | force `anthropic`, `openai` or `ollama` |
| `SPEC_DRIFT_MODEL` | override the model name |
| `NO_COLOR` | disable colours |

## Library use

```js
import { inspect, toMarkdown } from 'spec-drift';
const report = inspect({ spec: specMarkdown, specPath: 'docs/spec.md', diff: unifiedDiff, prBody });
console.log(report.summary.fidelity, report.summary.contradicted); // fidelity %, requirements out of tolerance
const comment = toMarkdown(report, { comment: true });
```

## Roadmap

- Map requirements to tests that ran (JUnit / coverage input), not only test names
- Enum and string constants as measured values (roles, statuses, feature flags)
- Spec-side drift: flag requirements edited in the same PR that also changes their code
- Multiple specs per PR, and monorepo spec discovery
- A trace export for [trace-graph](https://github.com/yashkkapilesh/trace-graph)
- PNG share card

## Contributing

Signals, units and noise patterns are small and data-driven: see [CONTRIBUTING.md](CONTRIBUTING.md) for setup, tests, and how to add a mapping signal, a unit or a noise pattern. To record a terminal demo, run `vhs docs/demo.tape` ([vhs](https://github.com/charmbracelet/vhs)). Please read the [Code of Conduct](CODE_OF_CONDUCT.md). Security issues: see [SECURITY.md](SECURITY.md).

## Part of the PM tools family

Small, local-first, deterministic tools for product managers:

- [momtest-lint](https://github.com/yashkkapilesh/momtest-lint): grades the interviewer, not the interview: a deterministic Interviewer Score for customer-interview transcripts
- [contradiction-miner](https://github.com/yashkkapilesh/contradiction-miner): research synthesis that surfaces disagreement (tensions backed by verified quotes) instead of averaging it away
- [pulse](https://github.com/yashkkapilesh/pulse): what the internet said about your product in the last 30 days, as a weekly digest
- [churn-autopsy](https://github.com/yashkkapilesh/churn-autopsy): a cause-of-death certificate and coroner's report for every customer you lost
- [interview-copilot](https://github.com/yashkkapilesh/interview-copilot): a quiet Chrome side-panel co-pilot for live interviews, with a coverage heatmap
- [prdroast](https://github.com/yashkkapilesh/prdroast): roast my PRD: a deterministic 12-dimension critic with a shareable score card
- [reqlint](https://github.com/yashkkapilesh/reqlint): ESLint for requirements: 25 EARS/INCOSE rules, SARIF, GitHub Action and VS Code extension
- [spec-bridge](https://github.com/yashkkapilesh/spec-bridge): compile a PRD into Spec Kit and OpenSpec specs with EARS acceptance criteria
- [receipts](https://github.com/yashkkapilesh/receipts): an evidence-graded PRD: every claim tagged Evidence / Assumption / Opinion and linked to its source
- [edge-oracle](https://github.com/yashkkapilesh/edge-oracle): the unhappy-path generator: turns a user story into a ranked edge-case matrix and Gherkin
- [spec-drift](https://github.com/yashkkapilesh/spec-drift): **this repo**
- [trace-graph](https://github.com/yashkkapilesh/trace-graph): "why does this feature exist?"
- [rice-calibrate](https://github.com/yashkkapilesh/rice-calibrate): a forecasting score for PMs
- [hippo-detector](https://github.com/yashkkapilesh/hippo-detector): roadmap provenance
- [premortem](https://github.com/yashkkapilesh/premortem): a red-team panel for bets
- [roadmap-timemachine](https://github.com/yashkkapilesh/roadmap-timemachine): churn analytics for roadmaps
- [statusd](https://github.com/yashkkapilesh/statusd): cross-tool status diffs
- [decision-ledger](https://github.com/yashkkapilesh/decision-ledger): product decision records
- [meeting-receipt](https://github.com/yashkkapilesh/meeting-receipt): the cost and outcome of every meeting
- [alignment-radar](https://github.com/yashkkapilesh/alignment-radar): misalignment heatmap
- [exec-lens](https://github.com/yashkkapilesh/exec-lens): docs rewritten for any audience
- [ab-sanity](https://github.com/yashkkapilesh/ab-sanity): would your A/B test survive a stats reviewer?
- [track-audit](https://github.com/yashkkapilesh/track-audit): tracking plan vs code
- [metric-tree](https://github.com/yashkkapilesh/metric-tree): north-star decomposition
- [launch-gate](https://github.com/yashkkapilesh/launch-gate): launch readiness in CI
- [post-launch-review](https://github.com/yashkkapilesh/post-launch-review): an open post-launch evaluation
- [screen2process](https://github.com/yashkkapilesh/screen2process): as-is processes from screen recordings
- [uat-runner](https://github.com/yashkkapilesh/uat-runner): from acceptance criteria to a recorded UAT run
- [rules-archaeologist](https://github.com/yashkkapilesh/rules-archaeologist): business rules from legacy code
- [change-impact](https://github.com/yashkkapilesh/change-impact): BRD diff and impact analysis
- [pm-wrapped](https://github.com/yashkkapilesh/pm-wrapped): a year-in-review for PMs
- [pm-bench](https://github.com/yashkkapilesh/pm-bench): an open benchmark of LLMs on PM work
- [product-sense-daily](https://github.com/yashkkapilesh/product-sense-daily): a daily product-sense puzzle
- [pm-interview-gym](https://github.com/yashkkapilesh/pm-interview-gym): mock PM interviews
- [product-md](https://github.com/yashkkapilesh/product-md): product.md + Product Context MCP, the anchor standard

If spec-drift caught a drifted number before your customers did, a star helps other PMs find it. Thank you!

## License

[MIT](LICENSE) © 2026 yashkkapilesh

The HTML report and share card embed two fonts under the SIL Open Font License 1.1: [Schibsted Grotesk](src/assets/fonts/OFL-SchibstedGrotesk.txt) and [JetBrains Mono](src/assets/fonts/OFL-JetBrainsMono.txt). The subset files and their licences live in `src/assets/fonts/`.
