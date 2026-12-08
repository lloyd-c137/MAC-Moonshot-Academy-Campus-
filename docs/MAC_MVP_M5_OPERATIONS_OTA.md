# MAC MVP M5 — Operations and OTA Foundation

Date: 2026-12-08  
State: `IN_PROGRESS / PARTIAL`

## Implemented

- Admin-only device inventory and registration. Registration creates an active one-to-one space binding, stores only the SHA-256 token hash, and returns the random bearer token once with a no-store response.
- Admin rebind increments `binding_revision`, revokes the old credential, issues a replacement token once, invalidates last displayed revision, and records an audit event. Suspend/retire revokes credentials; retirement also revokes the active binding.
- Device firmware manifest/download endpoints only serve published releases matching the hardware model stored for that authenticated device. The private R2 object is checked for exact length, SHA-256, and Ed25519 signature against `OTA_PUBLIC_KEY` before download.
- Added OTA result telemetry; a device report is recorded as a report, not treated as independent evidence that a firmware image booted safely.
- The online ESP32 target now polls the existing device-scoped release endpoint, checks hardware/key/version policy, streams to the inactive OTA slot, verifies SHA-256 and Ed25519 on the staged bytes, then reboots. It confirms application health only after a successful shared-calendar frame cycle and has a one-retry app-level fallback to the prior OTA slot. Queued OTA reports pause update checks; the running release is not reinstalled when its report is delayed; permanently rejected release versions are not retried in a loop.
- OTA is fail-closed until a device build supplies its hardware model, numeric firmware version, trusted signing-key ID and public key in `device_config.local.h`. No private key is in firmware or repository. Firmware release signing/publishing is not yet configured.
- Migration adds firmware byte length/signature metadata and per-device OTA result fields.
- Added a `TAB 终端` section to the existing `/admin`: register + bind, inventory/heartbeat/frame revision view, rebind with credential rotation, suspend, and retire all use the existing admin APIs. A returned bearer credential is held only in component memory and shown once in a dismissible dialog; the UI does not persist or log it.

## Validation

- `npm run test:device-admin-api` — PASS with handler mocks: role gate, one-time token response, rebind/token rotation, suspend and inventory read.
- `npm run test:ota-api` — PASS using an ephemeral Ed25519 test key: exact-hardware release metadata, private download, SHA-256, valid signature, invalid signature rejection, and device-scoped update report.
- `npm run test:tab-firmware-core` — PASS for release metadata policy, hardware/key/path/size rejection and numeric minimum-version checks.
- `npm run build:tab-firmware-online` — compile-checks the online OTA target. The current build image is approximately 312 kB against the local 4 MB ESP32 default partition table's 1.31 MB OTA slot; this is a local build result, not a hardware flash.
- `npm run validate:m0` — PASS after migrations 0001–0006 are applied to the local SQLite validation database.
- `npm run lint` — PASS.
- Browser smoke at `/admin` — PASS for navigation to the terminal panel, registration fields, space catalog, and fail-closed runtime error. Pure Vite has no Pages Functions, so the inventory request returned unavailable and no registration/mutation occurred. Screenshot: `output/playwright/mac-m5-tab-device-admin.png`.

## Not verified / blocked

- No Cloudflare D1/R2 binding or `OTA_PUBLIC_KEY` is configured; no live Pages Function or private bucket was exercised.
- There is no production release signing/upload/publish workflow or hardware trust-root provisioning. The example firmware version is intentionally non-semver; production OTA builds must set a numeric `x.y.z` version when a release has `minimum_version` policy.
- The admin UI has not been verified with a real administrator session or live D1; no device was registered from the browser.
- Device-side download, hash/signature verification, dual-slot staging, health confirmation, fallback and reporting are implemented and compile-checked only. They have not run on an ESP32. The app-level fallback does not prove bootloader rollback behavior, power-loss recovery or panel/network operation.
- The online image was not flashed. Physical hardware, live OTA, release signing, and recovery remain `NOT_TESTED` / `HARDWARE_UNVERIFIED`.
