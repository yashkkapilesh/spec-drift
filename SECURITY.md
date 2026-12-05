# Security Policy

## Supported versions

| Version | Supported |
| --- | --- |
| 0.1.x | Yes |
| < 0.1 | No |

## Reporting a vulnerability

Please **do not open a public issue**. Use GitHub private vulnerability reporting:
**Security → Report a vulnerability** on this repository.

- Acknowledgement within **3 business days**.
- Initial assessment and severity within **7 days**.
- Fix or mitigation for high/critical issues targeted within **30 days**, with credit in the release notes if you want it.

## Scope

In scope: the CLI, library, GitHub Action and the HTML/SVG/Markdown/SARIF it generates. For example: XSS in generated reports, Markdown injection in the PR comment (forged markers, mass @mentions), command injection through a git range or Action input, leaking `GITHUB_TOKEN` or LLM API keys, denial of service on a crafted spec or diff.

Out of scope: vulnerabilities in GitHub or third-party LLM providers, and findings that need an attacker who can already run arbitrary commands on your machine or edit your workflow files.

## Threat model (local-first)

- **Untrusted input**: specs, diffs, PR descriptions, commit messages and GitHub event payloads are all untrusted. A PR from a fork controls its diff and description. There is no `eval` (numbers in code are read by a small arithmetic parser), no shell and no dynamic `import`. Inputs are capped: spec 2 MB, diff 8 MB.
- **Git**: `--range` is validated against a strict pattern and passed to `git` with `execFileSync` and an argument array, never a shell. `src/git.js` is the only file allowed to use `child_process` (enforced by `npm run lint`).
- **Generated output**: all spec and diff text is escaped in HTML and SVG. The HTML report carries a strict CSP (`default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:`), has no scripts and loads no external resources. Text in the PR comment is neutralised so it cannot forge the comment marker, close HTML blocks or @mention people.
- **Network**: none by default. `--github` and `--comment` call the GitHub API over HTTPS only (`GITHUB_API_URL` must be HTTPS). `--llm` is opt-in and uses HTTPS only (plain HTTP only to localhost for Ollama). All requests time out after 30 seconds. Tokens and API keys come from env vars and are never written to disk, reports or logs.
- **Action**: inputs are passed to the CLI through environment variables, not interpolated into the shell script. The token is used only to post the comment.
- **Supply chain**: zero runtime dependencies. CI actions are pinned to full commit SHAs.
