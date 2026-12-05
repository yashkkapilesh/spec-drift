# Team invites

Owner: Growth squad. Status: approved. Version 1.2, last reviewed 2026-11-18.

## Problem

Workspace admins add teammates by sharing one login. Support sees 40 tickets a week from people locked
out after a password change. Admins need a proper way to invite people and see who has joined.

## Requirements

### Sending invites

- **INV-1**: Admins must be able to invite teammates by email from the Members page.
- **INV-2**: An admin can send at most 50 invites per day per workspace.
- **INV-3**: Invite links must expire after 14 days.
- **INV-4**: Invite emails shall include the workspace name and the inviter's name.
- **INV-5**: When an invite email bounces, the system shall mark the invite as `undeliverable` and keep it in the pending list.

### Pending invites

- **INV-6**: Admins can resend a pending invite; resending resets the expiry window.
- **INV-7**: Admins can revoke a pending invite with `DELETE /api/invites/:id`.
- **INV-8**: The pending list shall show at most 25 invites per page.

### Accepting an invite

- **INV-9**: When an invitee accepts, the system shall add them to the workspace with the Member role.
- **INV-10**: If the invite link has expired, the system shall show an "Invite expired" screen with a button to ask for a new invite.
- **INV-11**: Invitees must set a password of at least 12 characters.

### Roles and seats

- **INV-12**: Only Owners and Admins can change a member's role.
- **INV-13**: Invited Viewers shall not count toward billed seats.

## Non-functional requirements

- **INV-14**: The create-invite endpoint shall respond within 300 ms at p95.
- **INV-15**: Invite tokens shall contain at least 32 bytes of randomness.

## Acceptance criteria

```gherkin
Scenario: Expired invite link
  Given an invite that was sent 15 days ago
  When the invitee opens the invite link
  Then they see the "Invite expired" screen
  And they can ask the admin for a new invite
```

## Non-goals

- SSO and SCIM provisioning must wait for the Enterprise plan work.
- Bulk CSV import of 500 users is out of scope for v1.

## Open questions

- Should reminder emails go out after 3 days?
