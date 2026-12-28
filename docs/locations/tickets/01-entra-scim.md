# What Entra can send over SCIM

Type: `wayfinder:research`
Status: closed
Blocked by: none

## Question

What can Microsoft Entra provisioning tell Glimmer about people, location groups
and leavers, and what must Glimmer provide in return?

## Answer

From Microsoft's documentation, read on 2026-12-26. Nothing was tested against a
live tenant.

**What this decides**

- **Groups are flat.** Entra [reads only direct members of an assigned group](https://learn.microsoft.com/en-us/entra/identity/app-provisioning/how-provisioning-works)
  and does not support nested groups. "Site belongs to Market" cannot come from
  group nesting.
- **People can be synced without groups.** Entra can sync all users through a
  [filter on their attributes](https://learn.microsoft.com/en-us/entra/identity/app-provisioning/define-conditional-rules-for-provisioning-user-accounts).
  Microsoft recommends syncing assigned users for speed, so time the first sync.
- **Provisioning people is in the free tier.** Provisioning groups, or assigning
  people by group, [needs Entra ID P1 or P2](https://learn.microsoft.com/en-us/entra/fundamentals/licensing).

**What the spec must cover**

- **A second Entra app.** An app made through app registration, as sign-in uses,
  [cannot run automatic provisioning](https://learn.microsoft.com/en-us/entra/identity/app-provisioning/known-issues).
  A separate non-gallery app is needed.
- **Matching people.** Microsoft's example fills `externalId` from the mail
  nickname, which may be missing or not unique. Glimmer identifies people by
  Entra object ID, so the mapping must send that instead.
- **Office location.** Microsoft's example sends it as an address of type `other`, but
  the [known issues](https://learn.microsoft.com/en-us/entra/identity/app-provisioning/known-issues)
  say only `work` addresses are processed. Map it to a `work` address and test it.
- **Group names must be unique.** Entra finds groups by `displayName`. Groups are
  created empty, then members are added and removed with PATCH requests.
- **Leavers.** Disabled, deleted or unassigned people are sent as `active: false`.
  A permanent delete arrives about 30 days after a directory deletion. Glimmer
  must keep recognition history in both cases.
- **Returners.** Entra reactivates a person but does not automatically restore
  dynamic group membership. Glimmer should keep membership while they are inactive.
- **Failures.** Repeated errors slow provisioning to once a day. After more than
  four weeks, Entra turns it off.

**Security**

Entra signs in to the [SCIM endpoint](https://learn.microsoft.com/en-us/entra/identity/app-provisioning/use-scim-to-provision-users-and-groups)
in one of two ways:

- **A long-lived secret token** that Glimmer issues. This is the production choice.
  It can change the whole staff list, so the spec must cover storing it, comparing
  it safely, rotating it and limiting it to SCIM.
- **A token Entra issues itself.** Microsoft says to use this only for testing. Its
  audience is the same for every custom app, so it does not prove that the request
  came from Glimmer's own provisioning app.

SCIM removes the current Graph client secret and its permission to read the whole
directory, but it adds this new secret.

**Decided on 2026-12-27**

Entra syncs every non-guest user who has an `officeLocation`. Glimmer does not use
Entra groups, so it does not need P1. The filter still has to be tested, including
what happens when someone's office is cleared: Entra then treats them as a leaver.

**Corrected on 2026-12-28:** Entra [cannot filter on `userType`](https://learn.microsoft.com/en-us/entra/identity/app-provisioning/known-issues),
so it cannot test directly for guests. The [spec](../spec.md) filters on the sign-in
name instead, which contains `#EXT#` for most guests.
