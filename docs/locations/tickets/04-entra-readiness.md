# Check what Entra already has

Type: `wayfinder:task`
Status: open
Blocked by: none

## Question

Which of these are already true? Checked read-only on 2026-12-27.

| Check | Answer |
|---|---|
| `officeLocation` is filled in for all staff and means the Site where they work | Mostly |
| Each Site is spelled one way | Mostly |
| Only trusted administrators or the HR system can change `officeLocation` | Not confirmed |
| A group or attribute identifies Shared Services staff | Yes |
| Someone may create a non-gallery app | Yes |
| Glimmer's host may accept requests from Entra over the internet | Not checked |

Glimmer needs no all-staff group and no P1, because it does
[not use Entra groups](01-entra-scim.md).

This ticket stays open until the last row is answered and the gaps have a plan.

This repository is public. Record only short answers here, never names or counts.
