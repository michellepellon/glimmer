# How SCIM replaces directory sync

Type: `wayfinder:grilling`
Status: open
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
