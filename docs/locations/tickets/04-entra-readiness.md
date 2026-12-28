# Check what Entra already has

Type: `wayfinder:task`
Status: closed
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
| Glimmer's host may accept requests from Entra over the internet | Yes, planned but not tested |

Glimmer needs no all-staff group and no P1, because it does
[not use Entra groups](01-entra-scim.md).

This repository is public. Record only short answers here, never names or counts.

## Answer

Decided on 2026-12-28. Glimmer reads offices from Entra, which
an HR system fills in. The gaps have this plan:

| Gap | Plan |
|---|---|
| Some staff have no office | Fix real staff records before launch, in the HR system if it would overwrite changes made in Entra. Leave non-staff accounts blank, which keeps them out of Glimmer. |
| Some offices are misspelled or odd | An administrator connects them to the right Site in Glimmer. Fixing them in Entra is optional. |
| Changing an office changes what someone can see | Accepted, as long as only trusted administrators and systems can edit offices. Confirm who can before launch. |
| Clearing an office removes access | Accepted. Tell whoever maintains offices. Test that access returns when the office is filled in again. |
| Entra must reach Glimmer | Serve Glimmer from a public HTTPS address. The SCIM part accepts only requests with its secret token. |

Sign-in pages, bot checks and firewalls in front of Glimmer must let Entra's SCIM
requests through, because Entra cannot answer a challenge.
