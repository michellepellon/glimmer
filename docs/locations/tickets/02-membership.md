# Who belongs where

Type: `wayfinder:grilling`
Status: closed
Blocked by: none

## Question

Can a person belong to one Site or several, and does one of them count as home?

Cases the answer must settle:

- A float nurse works at three Sites in one week.
- A Market or Region leader covers many Sites but works at none of them.
- A Shared Services employee supports every Site. Is Shared Services one group,
  or several teams? Does it sit beside Regions or outside the tree?
- A new hire has an account but no office location yet.

## Answer

Decided on 2026-12-27.

- **Home Site.** Everyone outside Shared Services has one, from
  [Entra `officeLocation`](03-location-tree.md).
- **Extra access.** Administrators grant it in Glimmer, for a Site, a Market or a
  Region. A Market or Region grant includes Sites added there later.
- **End dates.** Any grant can have an optional end date, so temporary cover does not
  become permanent.
- **Shared Services.** An administrator marks an office as Shared Services in the same
  table that places Sites. It is one group outside the Regions, and not a Site.

The cases above:

| Who | Result |
|---|---|
| Float nurse | One home Site, plus a grant for each other Site |
| Market or Region leader | A grant for the whole Market or Region |
| Shared Services employee | Shared Services, with no home Site |
| New hire with no office yet | Not synced, so no access until the office is filled in |

What access lets someone see or do is settled in
[Who can recognize whom](05-who-can-recognize.md) and
[Who can see a recognition](06-who-can-see.md).
