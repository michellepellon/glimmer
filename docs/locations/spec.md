# Spec: locations in Glimmer

Ready to build. The [map](map.md) links to the reasons behind each decision, and
[CONTEXT.md](../../CONTEXT.md) defines the terms. Items marked **(builder's call)** were
not decided with the owner. They can change without reopening the design.

## Goal

An organization with many Sites can use Glimmer without showing every recognition
to everyone. Microsoft Entra supplies people and where they work.

**Not included:** local administrators, a Market or Region audience, Entra groups,
location pages, new reports in the app, posting to Teams channels.

## Rules

1. **Audience.** Each recognition is for Our Sites (the default) or Everyone.
2. **Who can read it.** You can read a recognition if any of these is true:
   - It is for Everyone.
   - You sent or received it.
   - The sender's or recipient's saved office belongs to one of your Sites.
3. **Your Sites** are your home Site plus every Site covered by your grants. Shared
   Services counts as one Site for its own staff. It cannot be granted, and its staff
   get no extra access.
4. **Grants** are for a Site, Market or Region. A Market or Region covers whatever is in
   it now, including Sites added later. An end date is the last day of access, in UTC
   **(builder's call)**.
5. **Administrators** follow the same reading rules as everyone else. Only the export
   shows them more.
6. **Making it narrower.** The sender, the recipient or an administrator can change
   Everyone to Our Sites. Nothing changes Our Sites to Everyone.
7. **Recognizing.** Anyone can recognize anyone active.
8. **Celebrations.** You see your own and those of people in your Sites.
9. **Older recognition**, sent before this feature, stays visible to Everyone.

The server applies every rule. The browser never receives a recognition, birthday or
start date that the person may not see.

## Data

| Table | Change |
|---|---|
| `locations` (new) | `id`, `kind` (`site`, `market`, `region` or `shared`), `name`, `parent`. A Site's parent is a Market or empty. A Market's parent is a Region or empty. The others have none. Names are unique within a kind, ignoring case. The migration adds the one `shared` row. |
| `offices` (new) | `name` exactly as Entra sends it (key), `location` (a Site, Shared Services or empty). Empty means not placed yet. |
| `grants` (new) | `employee`, `location` (a Site, Market or Region), `until` (date or empty). One per employee and location. |
| `employees` | Add `office`, pointing to `offices`. Empty until SCIM first supplies it. |
| `applause` | Add `sender_office`, `recipient_office` and `audience` (`sites` or `everyone`). |

**Why save the office and not the Site?** Connecting an office to a Site, or correcting a
wrong connection, then fixes older recognition too. A transfer changes the person's
office but not the offices saved with their older recognition.

**Migration.** Existing recognition gets `everyone` and no offices. New rows must state
their audience, so remove the column's default after filling it in.

## SCIM

Entra calls Glimmer at `https://<host>/scim`. This replaces the directory sync.

### Setup in Entra

1. Create a non-gallery enterprise app, separate from the sign-in app. Give it the
   address above and the secret token.
2. Turn off group provisioning.
3. Set the scope to all users, with two filters:
   - `physicalDeliveryOfficeName` **IS NOT NULL**
   - `userPrincipalName` **NOT REGEX MATCH** `.*#EXT#.*`, which leaves out guests. Entra
     [cannot filter on `userType`](https://learn.microsoft.com/en-us/entra/identity/app-provisioning/known-issues).
     A guest whose sign-in name was changed could pass, so check for them before launch.
4. Keep only these attribute mappings, and match people on `externalId`:

| Entra | Glimmer |
|---|---|
| `objectId` | `externalId` |
| `objectId` | `userName`, so Glimmer does not store email addresses **(builder's call)** |
| `displayName` | `displayName` |
| Entra's default on/off expression | `active` |
| `physicalDeliveryOfficeName` | `addresses[type eq "work"].formatted` |

5. Turn on [Prevent accidental deletions](https://learn.microsoft.com/en-us/entra/identity/app-provisioning/accidental-deletions)
   and set a notification email.

### Requests

| Request | Result |
|---|---|
| `GET /scim/Users?filter=externalId eq "…"` (or `userName`) | A list with one person or none. Include inactive people. |
| `GET /scim/Users` | A list. Supports `startIndex` and `count`. |
| `GET /scim/Users/{id}` | The person, or 404 |
| `POST /scim/Users` | 201. If the person exists, 409. |
| `PATCH /scim/Users/{id}` | 200 with the person, or 404 |
| `DELETE /scim/Users/{id}` | 204. Deactivates and keeps the row, because recognition refers to it. |
| `GET /scim/Groups` | An empty list, because Entra's connection test may ask for groups |
| `GET /scim/Schemas`, `/scim/ServiceProviderConfig` | Describe only what is supported |

- `id`, `externalId` and `userName` are all the Entra object ID. Refuse a change to them.
- Accept `op` in any letter case. Accept `active` as true or false, or as the text
  `"True"` or `"False"`. Accept changes with a `path`, or as an object without one.
  [Entra sends each of these forms](https://learn.microsoft.com/en-us/entra/identity/app-provisioning/application-provisioning-config-problem-scim-compatibility).
- Apply all changes in one PATCH together, or none.
- A new office name adds an unplaced office. Save the name exactly as sent.
- Never touch the manager allowance, birthday, start date, grants or history.
- Ignore attributes Glimmer does not use. Refuse other filters with 400.
- Answer with `application/scim+json` and SCIM's error format.

### Security

- `SCIM_TOKEN` is required in Entra mode. The server refuses to start if it is missing or
  shorter than 43 characters, the length of 32 random bytes in base64url.
- Compare it in constant time. It works only for `/scim`, and sign-in tokens do not.
- `/scim` does not exist in demo mode, which has no sign-in.
- Never log the token or request bodies.
- Login pages, bot checks and firewalls must let Entra reach `/scim`.

### Replacing the old sync

- Remove the Sync directory button, `POST /api/admin/sync`, the Microsoft Graph code,
  `ENTRA_CLIENT_SECRET` and the `User.Read.All` instructions.
- The migration deactivates everyone, except in a demo database. The first SCIM sync
  turns people back on.
- A listed administrator can sign in, and is made active, while they have no office.
  Once SCIM has supplied one, `active: false` blocks them like anyone else, even if they
  are still on the list.

## App requests

| Request | Change |
|---|---|
| `GET /api/dashboard` | Optional `location`. Returns the 50 newest recognitions the person may read, limited to that location if given. Refuse a location that is not theirs. |
| | `me` gains the home Site and granted locations, for the feed menu. |
| | Each recognition gains its audience and Site names. |
| | Each person gains a Site name and whether they are in your Sites. No birthdays, start dates or allowances. |
| `POST /api/applause` | Requires `audience`. The server reads both offices from its own data. A retry with a different audience gets 409, never a silent success. |
| `POST /api/applause/{id}/limit` | Changes Everyone to Our Sites under rule 6 |
| `GET /api/admin` | Adds locations, offices and grants |
| `PUT /api/admin/office` | Places an office |
| `PUT /api/admin/location` | Adds, renames or moves a Site, Market or Region |
| `PUT` and `DELETE /api/admin/grant` | Adds, changes or removes a grant |
| `GET /api/admin/export` | Adds columns after the existing ones: audience, then Site, Market and Region for the sender and for the recipient |

In the export, Sites come from the offices saved when it was sent, and Markets and Regions
are current. Leave them blank for older recognition and unplaced offices.

## Screens

The [screens ticket](tickets/10-screens.md) has the sketch.

**Feed**
- A menu lists All I can see, the home Site and each grant. Hide it when there is
  only one Site and no grant.
- Choosing a location shows recognition the person may read whose sender or recipient
  belongs there, including recognition for Everyone.
- Each post shows its Sites or Everyone. Posts for Everyone have a **Limit to our Sites**
  button for the people in rule 6. An older post has no saved offices, so limiting
  it leaves only the sender and recipient. Say so before changing it.

**Composer**
- Replace "Visible to everyone" with a choice under **Who will see this?** Our Sites is
  selected, and names the actual Sites once a teammate is picked.
- If an office is not placed, say so: "Maple Clinic. Ben's Site isn't set up yet."
- Always show "Don't include patient information." When Everyone is selected, show "All
  staff will see this. Remove any patient information."
- The teammate list shows your Sites first, then Shared Services. Searching finds
  everyone and shows each person's Site.

**Admin**
- One Sites table has each Site's office names, Market and Region, with unplaced
  offices first. Forms above it place an office in a new Site, an existing Site or
  Shared Services, and add or change locations.
- A Region belongs to the Market, so changing it changes every Site in that Market. Say so.
- Locations can be renamed but not deleted **(builder's call)**.
- Grants go in the existing employee panel, with an optional end date.

Everything works with a keyboard, a screen reader and a phone-width screen.

## Demo

- Region: North. Markets: Lakes and Coast.
- Sites: Maple Clinic and River Clinic in Lakes, Harbor Hospital in Coast.
- The demo user belongs to Maple Clinic and has a grant for Coast.
- Seed at least one person in Shared Services, one recognition for Everyone and one
  that the demo user cannot see.

Demo databases made before locations existed gain these locations the next time the
server starts. One office is a misspelling left for the administrator to place.

## Build order

Three pull requests, each safe to deploy alone:

1. **SCIM replaces the directory sync.** Offices are saved but nothing uses them yet.
2. **Locations in Admin.** Sites, Markets, Regions, Shared Services and grants.
3. **Audience.** Saved offices, reading rules, feed, composer, celebrations, export and
   demo. These must ship together, or the composer would promise something the
   server does not do. "Older recognition" means anything sent before this one.

Place every office between steps 2 and 3. Until then, people in an unplaced office
have no Site.

## Tests

- **Reading rules:** for each rule, one person who can read a recognition and one who
  cannot. Check the feed, the menu and celebrations.
- **Moves:** a transfer, a Site changing Market, a corrected office, an expired grant and a
  Shared Services employee.
- **Privacy:** private recognition never reaches the wrong person's dashboard response,
  even for an administrator. Neither do birthdays or start dates.
- **Limiting:** the sender, recipient and an administrator can. Others cannot, and cannot
  learn that a private recognition exists.
- **SCIM:** every request form above, a repeated create, leaving and returning, a wrong
  token, a sign-in token, demo mode and a short token at startup.
- **Upgrade:** an existing database keeps allowances, dates and history, and only listed
  administrators can sign in before the first sync.
- **Export:** new columns, and names that start with `=` stay harmless.

## Check with a real Entra tenant

Everything about Entra here comes from Microsoft's documentation. Nothing has been
tested live. Before launch, confirm that:

- [ ] Microsoft's SCIM Validator and Entra's connection test pass
- [ ] Both filters work, and no guest gets through
- [ ] The office arrives in the `work` address
- [ ] Clearing an office removes access, and filling it in again restores it
- [ ] A blocked account loses access, and history stays
- [ ] The first sync finishes in an acceptable time
- [ ] Prevent accidental deletions pauses a large removal
- [ ] The dashboard stays fast with the full staff list, which every open tab reloads each minute
- [ ] Teams sign-in works on desktop, web and phone
- [ ] Only trusted administrators and systems can change offices
