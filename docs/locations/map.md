# Locations in Glimmer

Label: `wayfinder:map`

## Destination

A build-ready spec, `docs/locations/spec.md`, for locations in Glimmer: Sites in
Markets in Regions, plus Shared Services. Microsoft Entra supplies people and
their Sites through SCIM. Recognition is private to a location by default,
and some is deliberately shared more widely. This pull request ends with the
spec. Code comes in later pull requests.

## Notes

- Terms: [CONTEXT.md](../../CONTEXT.md). Use the domain-modeling skill on every ticket.
- Setting: healthcare organizations with many sites. Visibility rules must be
  enforced by the server, not only hidden on screen.
- SCIM replaces today's Microsoft Graph directory sync. Two systems must not
  write the same staff list.
- Prefer the smallest design that works. Question every setting and role.
- This repository is public. Keep real site names, tenant IDs and staff details
  out of tickets.
- Tickets are files in [tickets](tickets). `Status` is `open`, `claimed` or
  `closed`. A ticket is ready when it is open and everything in `Blocked by` is
  closed. Record the answer in the ticket, then add one line below.

## Decisions so far

- [What Entra can send over SCIM](tickets/01-entra-scim.md): sync all non-guest users who have an office. No Entra groups, so no P1 license.
- [Where the location tree comes from](tickets/03-location-tree.md): Site comes from Entra `officeLocation`. Admins set the Market and Region for each Site in Glimmer.
- [Who belongs where](tickets/02-membership.md): one home Site each. Admins grant extra Sites, Markets or Regions, with an optional end date. Shared Services is one group outside the Regions.
- [Who can recognize whom](tickets/05-who-can-recognize.md): anyone can recognize anyone. The picker shows your own Sites first, and search finds everyone else.
- [Who can see a recognition](tickets/06-who-can-see.md): the home Sites of the sender and recipient by default, or Everyone if the sender chooses. The composer warns against patient information.
- [What happens to history when people or Sites move](tickets/07-moves-and-closures.md): recognition stays with the Sites it was sent from and to. A Site takes its history with it when it changes Market.
- [Who administers a location](tickets/08-administration.md): the same HR administrators as today, with no local ones. They can connect a renamed or misspelled office to an existing Site.
- [How locations look in the app](tickets/10-screens.md): a menu above the feed, a label on every post, and a composer that names the Sites that will see it.
- [Check what Entra already has](tickets/04-entra-readiness.md): Entra is the source for offices, and each gap has a plan. Glimmer needs a public HTTPS address.
- [How SCIM replaces directory sync](tickets/09-scim-changeover.md): the old sync is removed, a secret token protects SCIM, and an upgrade pauses access until the first sync.

## Not yet specified

- **Celebrations.** Whether birthdays and anniversaries follow the same rules as recognition.
- **Reporting.** Whether exports and totals need Site, Market and Region columns.
- **Existing installs.** What people see between the upgrade and the first SCIM sync.
- **Demo.** What fictional locations the demo needs to show the idea.

## Out of scope

- Building the feature. It follows the spec, in separate pull requests.
- Posting recognition to Teams channels. Glimmer does not do this today.
