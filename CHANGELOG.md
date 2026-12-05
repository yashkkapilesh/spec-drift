# Changelog

## Unreleased

- Improve report navigation, keyboard focus, mobile controls, and print behavior while retaining the tool-specific visual system.

All notable changes to this project are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-05

### Added

- `spec-drift check`: inspect a change against its spec from a diff file (or stdin), a local commit range (`--range`) or a GitHub PR (`--github`).
- Spec discovery: `--spec`, a `Spec:` commit trailer, a link or path in the PR description, `.spec-drift.json`, or a single spec file changed in the diff.
- Requirement extraction from Markdown specs and PRDs (ID bullets, must/shall/should sentences, EARS, tables, requirement headings) and Gherkin scenarios; non-goals and open questions are skipped.
- Deterministic mapping of diff chunks to requirements with explainable signals: requirement ID, identifiers, routes and UI text, IDF-weighted term overlap, names, paths, constants and PR claims.
- Numeric tolerance checks: constants in code are evaluated without `eval`, converted between units and compared with the requirement's nominal and tolerance ("at most", "at least", "within").
- Four statuses (in tolerance, out of tolerance, changed but not in the spec, not touched) and a spec fidelity score, with `--expect-all` to count untouched requirements.
- Output formats: terminal (80 columns), Markdown PR comment, JSON, self-contained HTML inspection report (strict CSP, light and dark, works at 400px), SARIF 2.1.0, 1200x630 SVG share card and a shields.io badge.
- Gates: `--fail-under`, `--max-contradictions`, `--max-unspecified` (exit code 1).
- `--comment`: post or update one PR comment in place.
- Composite GitHub Action with job summary, PR comment and SARIF output.
- Agent Skill (`skill/spec-drift/SKILL.md`), `spec-drift reqs`, keyless `demo` command.
- Optional BYOK `--llm` review notes (Anthropic, OpenAI-compatible, Ollama) with `--dry-run`; they never change the score.

[0.1.0]: https://github.com/yashkkapilesh/spec-drift/releases/tag/v0.1.0
