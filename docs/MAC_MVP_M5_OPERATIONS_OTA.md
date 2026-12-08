# MAC MVP M5 — Operations and OTA Foundation

Date: 2026-12-08  
State: `IN_PROGRESS / PARTIAL`

## Implemented

- Admin-only device inventory and registration. Registration creates an active one-to-one space binding, stores only the SHA-256 token hash, and returns the random bearer token once with a no-store response.
- Admin rebind increments `binding_revision`, revokes the old credential, issues a replacement token once, invalidates last displayed revision, and records an audit event. Suspend/retire revokes credentials; retirement also revokes the active binding.
- Device firmware manifest/download endpoints only serve published releases matching the hardware model stored for that authenticated device. The private R2 object is checked for exact length, SHA-256, and Ed25519 signature against `OTA_PUBLIC_KEY` before download.
- Added OTA result telemetry; a device report is recorded as a report, not treated as independent evidence that a firmware image booted safely.
- Migration adds firmware byte length/signature metadata and per-device OTA result fields.

## Validation

- `npm run test:device-admin-api` — PASS with handler mocks: role gate, one-time token response, rebind/token rotation, suspend and inventory read.
- `npm run test:ota-api` — PASS using an ephemeral Ed25519 test key: exact-hardware release metadata, private download, SHA-256, valid signature, invalid signature rejection, and device-scoped update report.
- `npm run validate:m0` — PASS after migrations 0001–0006 are applied to the local SQLite validation database.
- `npm run lint` — PASS.

## Not verified / blocked

- No Cloudflare D1/R2 binding or `OTA_PUBLIC_KEY` is configured; no live Pages Function or private bucket was exercised.
- There is no production release signing/upload/publish workflow or hardware trust-root provisioning.
- Firmware does not yet download, verify signatures, stage a dual-slot update, health-check, roll back, or report from an actual boot. Device endpoints alone do not satisfy OTA release acceptance.
- The existing fixed-frame image compiles but was not flashed in this milestone. Physical hardware and rollback remain `NOT_TESTED`.
