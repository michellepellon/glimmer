# Where the location tree comes from

Type: `wayfinder:grilling`
Status: closed
Blocked by: [What Entra can send over SCIM](01-entra-scim.md)

## Question

Entra sends flat groups. Who tells Glimmer which Market a Site is in, and which
Region a Market is in?

- An administrator arranges the tree in Glimmer after groups arrive.
- Group names carry it, such as `Region / Market / Site`. Names must then stay exact.
- Each person arrives with Region, Market and Site attributes, and groups are not needed.

Also settle how Glimmer tells a location group from any other assigned group,
and what happens when a Site moves to another Market.

## Answer

Decided on 2026-12-27.

- **Site comes from Entra.** Each person's `officeLocation` names their Site and
  arrives through SCIM. On-premises Active Directory calls this field
  `physicalDeliveryOfficeName`.
- **Market and Region are set once per Site in Glimmer's Admin.** Entra has no
  standard attribute for either.
- **Groups do not define the tree**, so Glimmer does not need a group for each Site
  to know where someone works.

**Why not store all three on each person?** Two people at one Site could end up in
different Markets, and moving a Site would mean updating everyone who works there.
Here it is one change in Admin. The cost is that someone must place each new Site.

**Renamed or misspelled offices:** an administrator can connect more than one office
name to the same Site. Decided on 2026-12-28.

**Unplaced offices and Sites.** Confirmed on 2026-12-28.

- An office that Glimmer does not know gives no Site access and appears in Admin to
  fix. People with a blank office are not synced, so they cannot sign in.
- A Site with no Market or Region yet still works as a Site.

What happens to older recognition when a Site moves is settled in
[What happens to history when people or Sites move](07-moves-and-closures.md).
