# How locations look in the app

Type: `wayfinder:prototype`
Status: closed
Blocked by: [Who can see a recognition](06-who-can-see.md)

## Question

How should the feed show and switch between locations, and how should the composer
say who will see a recognition before it is sent? Make a rough version to react
to, including a phone width and a person with several locations.

## Answer

Decided on 2026-12-28 from a text sketch with made-up Sites. It has not been checked
on a phone or with a screen reader.

```
Recent recognition
[ All I can see        v ]  [ All company values v ]
  All I can see
  Maple Clinic (home)
  River Clinic
  Lakes Market

Ana Ruiz recognized Ben Cole             2h ago
"Thanks for covering the front desk."
* Teamwork     Maple Clinic, River Clinic

Dee Park recognized Eli Moss             1d ago
"The new schedule works so well."
* Ownership    Everyone
```

```
Who will see this?
(o) Our Sites   Maple Clinic and River Clinic
( ) Everyone    All staff in Glimmer

Don't include patient information.

[ Send recognition ]
```

- **Feed menu:** lists the home Site and each grant. People with one Site and no grants
  do not see it. The server fetches each location's posts, because filtering the 50
  newest on screen could make quieter Sites look empty.
- **Labels:** every post shows its Sites or Everyone.
- **Composer:** names the actual Sites once a teammate is picked, replacing today's
  "Visible to everyone" line.
- **Everyone:** choosing it changes the reminder to "All staff will see this. Remove
  any patient information."
- **Changing Everyone back:** the sender, the recipient and administrators get a
  "Limit to our Sites" button on the post.
- **Admin:** one Sites table shows each Site's office names, Market and Region, with
  unplaced Sites first. Grants go in the existing employee panel.

No location tree, map or separate Site pages. The menu covers the need.
