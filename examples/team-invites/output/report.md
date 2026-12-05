### spec-drift: INV-3 is out of tolerance

**Spec fidelity 77%** for PR #142 against `docs/specs/team-invites.md`. The spec says 14 days; this change sets INVITE_TTL_DAYS to 7 days (it was 14 days). 10 requirements are in tolerance, 2 files have changes no requirement describes and 5 were not touched.

| Spec fidelity | In tolerance | Out of tolerance | Unspecified files | Not touched |
| ---: | ---: | ---: | ---: | ---: |
| **77%** | 10 | 1 | 2 | 5 |

#### Out of tolerance (1)

- **INV-3**: Invite links must expire after 14 days.
  - Spec: **14 days** (`docs/specs/team-invites.md:16`). Code: **7 days** (`src/invites/config.ts:2`, `export const INVITE_TTL_DAYS = 7; // shortened after the security review`), was 14 days before this change.
  - Fix: Set INVITE_TTL_DAYS back to 14 days, or, if 7 days is the new decision, update INV-3 in the spec in this PR so the two agree.

#### Changed but not in the spec (2)

- `src/invites/domain-allowlist.ts`: new file, 6 lines with no requirement: `autoJoinByDomain` (L4-10). Add it to the spec or split it into its own PR.
- `src/analytics/track.ts`: new file, 4 lines with no requirement: `trackInviteSent` (L3-6), `trackInviteAccepted` (L7-9). Add it to the spec or split it into its own PR.

#### Specified but not touched (5)

_Not counted against fidelity. A PR often implements part of a spec._

- **INV-10** (line 29): If the invite link has expired, the system shall show an "Invite expired" screen with a button to ask for a new invite.
- **INV-12** (line 34): Only Owners and Admins can change a member's role.
- **INV-13** (line 35): Invited Viewers shall not count toward billed seats.
- **INV-14** (line 39): The create-invite endpoint shall respond within 300 ms at p95.
- **AC-1** (line 45): Expired invite link: Given an invite that was sent 15 days ago When the invitee opens the invite link Then they see the "Invite expired" screen And they can ask the admin for a new invite

<details><summary>In tolerance (10)</summary>

| ID | Requirement | Evidence | Test | Confidence |
| --- | --- | --- | --- | ---: |
| INV-1 | Admins must be able to invite teammates by email from the Members page. | `src/routes/invites.ts:7` invites.post /api/invites: shares the terms admin, invit, email, member | none | 55% |
| INV-2 | An admin can send at most 50 invites per day per workspace. (measured 50 invites, nominal ≤ 50 invites) | `src/invites/service.ts:11` sendInvite: shares the terms send, invit, day, workspac | `test/invites.test.ts:5` | 92% |
| INV-4 | Invite emails shall include the workspace name and the inviter's name. | `src/emails/invite-email.ts:4` sendInviteEmail: shares the terms invit, email, workspac, nam | none | 68% |
| INV-5 | When an invite email bounces, the system shall mark the invite as undeliverable and keep it in the pending list. | `src/invites/service.ts:38` markBounced: names undeliverable; shares the terms invit, bounc, mark, undeliverabl | none | 96% |
| INV-6 | Admins can resend a pending invite; resending resets the expiry window. | `src/invites/service.ts:28` resendInvite: shares the terms resend, invit, expir | `test/invites.test.ts:10` | 91% |
| INV-7 | Admins can revoke a pending invite with DELETE /api/invites/:id. | `src/routes/invites.ts:21` invites.delete /api/invites/:id: route /api/invites/:id; shares the terms admin, revok, invit, api | none | 93% |
| INV-8 | The pending list shall show at most 25 invites per page. (measured 20 invites, nominal ≤ 25 invites) | `src/invites/service.ts:42` listPendingInvites: shares the terms pend, invit, pag | none | 79% |
| INV-9 | When an invitee accepts, the system shall add them to the workspace with the Member role. | `src/invites/service.ts:46` acceptInvite: shares the terms invit, accept, workspac, member | `test/invites.test.ts:22` | 87% |
| INV-11 | Invitees must set a password of at least 12 characters. (measured 12 characters, nominal ≥ 12 characters) | `src/auth/password.ts:1` shares the terms password, character; MIN_PASSWORD_LENGTH = 12 | none | 80% |
| INV-15 | Invite tokens shall contain at least 32 bytes of randomness. (measured 32 bytes, nominal ≥ 32 bytes) | `src/invites/config.ts:6` shares the terms invit, token, byt; INVITE_TOKEN_BYTES = 32 | none | 71% |

</details>

<sub>Spec fidelity = 10 in tolerance / (10 + 1 out of tolerance + 2 unspecified files) = 77%. Deterministic, generated locally by [spec-drift](https://github.com/yashkkapilesh/spec-drift) 0.1.0.</sub>
