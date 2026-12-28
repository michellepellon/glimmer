# How SCIM replaces directory sync

Type: `wayfinder:grilling`
Status: closed
Blocked by: [Who belongs where](02-membership.md), [Where the location tree comes from](03-location-tree.md), [Check what Entra already has](04-entra-readiness.md)

## Question

How does an organization move from the Sync directory button to SCIM without
losing manager allowances, dates or history?

- Is Graph sync removed, or kept for organizations without Entra ID P1? Only one
  may be active.
- Who creates, stores and rotates the SCIM secret token described in
  [What Entra can send over SCIM](01-entra-scim.md)?
- How does the first administrator get in before anyone has been provisioned?
- What happens if a mistake in Entra unassigns a whole Site?

## Answer

Decided on 2026-12-28.

- **The old sync goes.** Remove the Sync directory button, its client secret and its
  permission to read the whole directory. SCIM works without P1, so no organization
  needs both.
- **SCIM secret token.** The operator generates a long random token and stores it in the
  host's secret settings and in Entra. To change it, replace both. Entra's updates fail
  until they match.
- **First administrator.** Gets in through the administrator list in the server
  settings, as today.
- **Existing installs.** After the upgrade, everyone except listed administrators loses
  access until the first SCIM sync restores them. Otherwise, people Entra never sends
  would keep access. Allowances, dates and history stay, matched by Entra object ID.
- **Mistakes in Entra.** Turn on
  [Prevent accidental deletions](https://learn.microsoft.com/en-us/entra/identity/app-provisioning/accidental-deletions).
  It pauses provisioning and emails an administrator when removals pass a set limit.
  Glimmer only deactivates people, so they can be restored.

**The cost:** a mistake smaller than the limit still goes through, and those people lose
access until it is fixed.
