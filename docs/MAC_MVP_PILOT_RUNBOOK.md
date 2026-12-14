# MAC MVP V1 Pilot Runbook

Date: 2026-12-08
Pilot state: `BLOCKED — not authorized or provisioned`

This runbook describes remaining controlled pilot steps. A limited Production web publish and D1/R2 binding exist (see `MAC_PRODUCTION_RELEASE.md`); this is not evidence that a current school schedule, authenticated workflow, physical device, or campus pilot is ready.

## Current implementation boundary

- The repository contains D1 migrations through `0012_seiue_sync_state.sql`. Production `mac-github` is bound to D1 `general` and private R2 `mac-production`; the remote D1 records migrations `0001`–`0012`. No migration is to be applied by this runbook.
- Required runtime bindings are named `DB` (D1), `FRAMES` (private R2), `FIRMWARE` (private R2), `OTA_PUBLIC_KEY` (Ed25519 public key material), and `OTA_SIGNING_KEY_ID` (the permitted release-key ID).
- Environment-specific resource IDs are not checked in. Production binding names were verified by the live Pages runtime and read-only D1 query. Do not guess or reuse another project’s IDs or credentials.
- Production session authentication still has no school identity/OIDC issuer. An isolated Staging-only test login exists behind `MAC_ENV=staging` and separate 32+ character admin/member secrets; live Production reports the route disabled. Admin/member writes remain blocked: Production has no approved identity issuer, while Staging has no isolated D1 or test secrets.
- No current authoritative dated schedule has been imported into D1. The Week 12 reconstruction remains historical/inferred.
- Booking is disabled by seeded policy. No space opening hours, freshness thresholds, or booking windows have school approval/configuration.
- The shared-calendar full-day frame producer and continuous-online firmware target are implemented and locally tested. Production D1/R2 bindings exist, but no uploaded CJK font, approved current schedule, device credential/config, Cron, production frame generation or physical device refresh is verified.
- Device OTA now has a signed-release package command, an admin same-origin publishing endpoint, a private-R2 download path, and a compile-checked device updater with metadata-bound Ed25519 validation and app-level fallback. No release key, live publishing, device-pinned key, actual dual-slot boot, or rollback has been tested on hardware.

## Authorized preview setup sequence

1. Resolve the Cloudflare D1 quota blocker recorded in `docs/MAC_MVP_BLOCKERS.md`. The private R2 bucket `mac-mvp-staging` already exists in the MAC account. Create a MAC-only preview D1 after the account owner expands the quota or identifies an approved MAC database for replacement; do not reuse/delete an unrelated project database.
2. Record the verified D1 ID and bind DB/R2 in Pages Preview only. Review and apply every repository migration in order to that preview D1; do not target Production from a developer checkout.
3. Apply `migrations/0002_seed_source_spaces.sql`. It seeds source identity metadata only; booking/public access remains disabled and no geometry is certified.
4. Configure an approved school identity provider and session issuer. Verify CSRF, role mapping, expiry, revocation, and audit behavior before enabling any write route.
5. Load a current, school-authorized dated schedule into the shared calendar. Record source, coverage, freshness, sync time, idempotency scope, and unresolved conflicts. Do not use the historical Week 12 reconstruction as current truth.
6. Obtain explicit approval for a specific pilot space’s public visibility, opening hours, booking rules, and schedule freshness. Only then set `bookable=1` and the complete policy fields; reject incomplete/unknown coverage.
7. Implement and validate the server-side snapshot/frame producer before binding a real device. A device manifest must be complete for the local day and each private mono1 object must match stored length and SHA-256.
8. Register a device through the admin API. Store the returned bearer token directly in the approved device provisioning flow; it is shown once and must not be pasted into chat, logs, or Git. Bind exactly one approved space.
9. Use a non-production device/profile to validate config, manifest, private frame download, hash checks, heartbeat, physical refresh result, offline cache, recovery, and schedule/event/booking changes.
10. Test the complete QR booking/cancel path with approved test identities and a non-production room. Verify that course/event conflicts fail safely and are visible to operators.
11. Provision an approved Ed25519 release key and matching server/device public keys through the approved secret/configuration channels. Build the online firmware with a numeric version, package it with `TAB_OTA_SIGNING_KEY_PEM` injected from fnox, publish the `.bin` and `release.json` through the TAB admin form, then verify physical dual-slot boot confirmation, failed-update rollback, compatibility checks, and measured refresh before any OTA pilot. The local build and handler tests are not this acceptance.

## Production and physical installation gate

Before production or school installation, obtain written authorization for the environment, identity scopes, timetable and personal-data disclosure, pilot room, device installation and continuous power, and operational contacts. Review Cloudflare quotas/costs and backup/rollback procedure. None of those permissions or checks are inferred by this PR.

Never deploy this branch directly to production, migrate a production D1, import real student/user data, change a physical device, or alter battery/eFuse/bootloader security settings without the corresponding explicit authorization.

## Rollback outline

- Roll back the Pages deployment to the last known-good release through the approved Cloudflare release process.
- Disable new bookings by setting the approved space policy closed; do not delete booking/calendar history.
- Suspend or retire a device through the audited admin endpoint, which revokes its credential; rebind issues a replacement credential and increments binding revision.
- Revoke an OTA release by changing its release state through the approved release operator procedure. Do not overwrite an already published object.
- Database migrations are additive in this branch. A production rollback plan must be reviewed against the actual D1 snapshot and data state before execution.

## Local evidence commands

```sh
npm run validate:m0
npm run test:tab-schedule
npm run test:device-api
npm run test:events-api
npm run test:bookings-api
npm run test:device-admin-api
npm run test:ota-api
npm run validate:calendar-conflicts
npm run test:tab-firmware-core
npm run build:tab-firmware-fixed
npm run lint
npm run build
```

These commands provide local code/contract evidence only. They do not prove live Cloudflare, school identity, production behavior, physical panel refresh, network recovery, OTA rollback, or campus-pilot acceptance.
