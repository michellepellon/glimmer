# Glimmer for Microsoft Teams

This template needs an HTTPS host and a single-tenant Entra app registration. The demo runs independently.

1. Use a fresh PostgreSQL database for your tenant. For Compose, use a distinct project name and volume, a strong database password, and a reverse proxy with HTTPS. Set `POSTGRES_PASSWORD` before the first start: the server refuses the demo password, and changing the variable later does not change the password of an existing database. A database on another server (`PGHOST`) must offer TLS with a certificate that Node.js trusts for its host name. Keep demo mode off the network. The server rejects a database bound to a different tenant or to the demo.
2. Follow [Microsoft's tab SSO guide](https://learn.microsoft.com/en-us/microsoftteams/platform/tabs/how-to/authentication/tab-sso-overview). Expose `api://<host>/<client-id>` with the delegated scope `access_as_user`. Request v2 access tokens and preauthorize the Teams desktop, mobile and web clients.
3. Set `APP_MODE=entra` and provide the tenant ID, client ID, a random SCIM token and comma-separated administrator object IDs shown in `.env.example`. Keep secrets out of Git and the manifest. Recreate the app container after changing environment variables.
4. Copy `manifest.json` and both PNG icons into a packaging directory. Replace the placeholder GUIDs with your Entra application ID and change every example hostname to your HTTPS host. Provide your own developer, privacy and terms URLs. [Check the manifest](https://learn.microsoft.com/en-us/microsoftteams/platform/tabs/how-to/authentication/tab-sso-manifest), zip the three files at the archive root and upload the app to Teams.
5. Connect Entra to Glimmer as described in [Staff from Entra](#staff-from-entra). Until the first sync, only the listed administrators can sign in.
6. Open the tab as a listed administrator. Set manager allowances, optional birthdays (month and day) and start dates in Admin. A manager allowance does not grant admin access.

## Staff from Entra

Entra sends people to Glimmer through SCIM, a standard for keeping staff lists in step. The host must accept HTTPS requests from Entra at `/scim`, so login pages, bot checks and firewalls must let them through.

1. In the Entra admin center, create an enterprise application that is not from the gallery. Keep it separate from the app used for sign-in.
2. Under **Provisioning**, choose automatic. Set the tenant URL to `https://<host>/scim` and the secret token to the value of `SCIM_TOKEN`, then test the connection.
3. Turn off group provisioning. For users, set the scope to all users and add two filters: `physicalDeliveryOfficeName` **IS NOT NULL**, and `userPrincipalName` **NOT REGEX MATCH** `.*#EXT#.*`. The second leaves out most guests. Entra cannot filter on user type, so check that no guest gets through.
4. Keep only these user mappings and match people on `externalId`:

   | Entra | Glimmer |
   |---|---|
   | `objectId` | `externalId` |
   | `objectId` | `userName` |
   | `displayName` | `displayName` |
   | The default on/off expression | `active` |
   | `physicalDeliveryOfficeName` | `addresses[type eq "work"].formatted` |

5. Turn on [Prevent accidental deletions](https://learn.microsoft.com/en-us/entra/identity/app-provisioning/accidental-deletions) with a limit and a notification email.
6. Provision one person on demand and check them in Glimmer. Then start provisioning.
7. In Glimmer, open **Admin → Sites** and connect each office to a Site or to Shared Services. Several offices can belong to one Site, which handles misspellings. Add Markets and Regions if you use them.

People who leave, are blocked or lose their office in Entra lose access. Their recognition stays. To change the token, replace it in both places. Entra's updates fail until they match.

**Upgrading from the Sync directory button:** the upgrade deactivates everyone, and the first sync turns people back on. Listed administrators can still sign in. Allowances, dates and history are kept. Set `SCIM_TOKEN` first, then remove `ENTRA_CLIENT_SECRET` and the `User.Read.All` permission from the sign-in app.

These steps follow Microsoft's documentation and have not been tested against a live tenant.

## Notes

The tab displays recognition and milestones inside the app. It does not post messages to channels. Milestones use UTC and observe February 29 on February 28 in non-leap years.
