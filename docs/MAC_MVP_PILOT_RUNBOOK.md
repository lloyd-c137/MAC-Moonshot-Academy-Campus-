# MAC MVP V1 Pilot Runbook

Date: 2026-12-08
Pilot state: `BLOCKED — not authorized or provisioned`

This runbook describes the remaining controlled steps. It is not evidence that a preview, production deployment, school system, or device has been configured.

## Current implementation boundary

- The repository contains D1 migrations 0001–0006 and Pages Function handlers.
- Required runtime bindings are named `DB` (D1), `FRAMES` (private R2), `FIRMWARE` (private R2), and `OTA_PUBLIC_KEY` (Ed25519 public key material).
- The checked-out repository has no `wrangler.toml`/`wrangler.jsonc` with environment-specific resource IDs and no verified live bindings. Do not guess or reuse another project’s IDs or credentials.
- Current session authentication has no school identity/OIDC issuer or session creation route. Admin and member writes fail closed until an approved issuer is configured.
- No current authoritative dated schedule has been imported into D1. The Week 12 reconstruction remains historical/inferred.
- Booking is disabled by seeded policy. No space opening hours, freshness thresholds, or booking windows have school approval/configuration.
- Device APIs can consume private frame metadata/objects, but a schedule-to-Space-Snapshot-to-frame producer is not complete. Existing firmware remains an offline fixed-frame build.
- OTA server code can verify a published artifact against the configured Ed25519 public key; no release signing/publishing workflow or on-device dual-slot updater exists.

## Authorized preview setup sequence

1. Create separate Cloudflare preview D1 and private R2 resources in the correct account; record their IDs and bindings in the project’s approved Cloudflare configuration. Keep production resources separate.
2. Review and apply migrations 0001–0006 to the preview D1 only. Use the project’s environment-specific migration command after the D1 name is configured; do not target a production database from a developer checkout.
3. Apply `migrations/0002_seed_source_spaces.sql`. It seeds source identity metadata only; booking/public access remains disabled and no geometry is certified.
4. Configure an approved school identity provider and session issuer. Verify CSRF, role mapping, expiry, revocation, and audit behavior before enabling any write route.
5. Load a current, school-authorized dated schedule into the shared calendar. Record source, coverage, freshness, sync time, idempotency scope, and unresolved conflicts. Do not use the historical Week 12 reconstruction as current truth.
6. Obtain explicit approval for a specific pilot space’s public visibility, opening hours, booking rules, and schedule freshness. Only then set `bookable=1` and the complete policy fields; reject incomplete/unknown coverage.
7. Implement and validate the server-side snapshot/frame producer before binding a real device. A device manifest must be complete for the local day and each private mono1 object must match stored length and SHA-256.
8. Register a device through the admin API. Store the returned bearer token directly in the approved device provisioning flow; it is shown once and must not be pasted into chat, logs, or Git. Bind exactly one approved space.
9. Use a non-production device/profile to validate config, manifest, private frame download, hash checks, heartbeat, physical refresh result, offline cache, recovery, and schedule/event/booking changes.
10. Test the complete QR booking/cancel path with approved test identities and a non-production room. Verify that course/event conflicts fail safely and are visible to operators.
11. Complete firmware signing, device-pinned signature verification, dual-slot boot confirmation, failed-update rollback, compatibility checks, and measured physical refresh before any OTA pilot.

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
