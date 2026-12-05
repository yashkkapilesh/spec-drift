## Team invites: send, resend and revoke

Implements the first half of the [team invites spec](docs/specs/team-invites.md) (INV-1 to INV-9, INV-11, INV-15).

- Daily invite limit, page size and token length now live in `src/invites/config.ts`
- Shortened invite expiry to 7 days after the security review
- Adds domain allow-list auto-join, so people from the company domain skip the invite (follow-up spec to come)
- Tracks `invite_sent` and `invite_accepted` analytics events

The expired-invite screen (INV-10) and the seat rules (INV-13) come in the next PR.
