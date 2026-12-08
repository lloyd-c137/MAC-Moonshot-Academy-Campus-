# MAC MVP M5 — Operations and OTA Foundation

Date: 2026-12-08  
State: `IN_PROGRESS / PARTIAL`

## Implemented

- Admin-only device inventory and registration. Registration creates an active one-to-one space binding, stores only the SHA-256 token hash, and returns the random bearer token once with a no-store response.
- Admin rebind increments `binding_revision`, revokes the old credential, issues a replacement token once, invalidates last displayed revision, and records an audit event. Suspend/retire revokes credentials; retirement also revokes the active binding.
- Device firmware manifest/download endpoints only serve published releases matching the hardware model stored for that authenticated device. The private R2 object is checked for exact length, SHA-256, and Ed25519 signature against `OTA_PUBLIC_KEY` before download.
- Added OTA result telemetry; a device report is recorded as a report, not treated as independent evidence that a firmware image booted safely.
- The online ESP32 target now polls the existing device-scoped release endpoint, checks hardware/key/version policy, streams to the inactive OTA slot, verifies SHA-256 and Ed25519 on the staged bytes, then reboots. It confirms application health only after a successful shared-calendar frame cycle and has a one-retry app-level fallback to the prior OTA slot. Queued OTA reports pause update checks; the running release is not reinstalled when its report is delayed; permanently rejected release versions are not retried in a loop.
- OTA is fail-closed until a device build supplies its hardware model, numeric firmware version, trusted signing-key ID and public key in `device_config.local.h`. No private key is in firmware or repository. The local signing package and admin publishing path are implemented but have not been configured with a real key or used against live storage.
- Added a host-side release packager using Node's Ed25519 support and the existing shared release-signing payload. It requires `TAB_OTA_SIGNING_KEY_PEM` from the approved secret provider, signs version/model/hash/length/minimum-version/key-ID metadata, checks the 1,310,720-byte app-slot limit, self-verifies, and emits `firmware.bin` plus `release.json` without exporting the private key.
- Added `POST /api/admin/firmware/releases` and a publish form inside the existing TAB admin section. The handler requires a real admin session, same-origin request, private R2 binding, server public key and matching signing key ID; it verifies digest/signature, checks monotonic version per hardware model, writes to private R2 then atomically inserts the published D1 row and audit event. A failed D1 write attempts to delete the unreferenced R2 object.
- The release signature covers canonical metadata, not only the image hash. This binds the selected hardware model and version to the signed artifact and is verified again by both the download handler and device.
- Migration adds firmware byte length/signature metadata and per-device OTA result fields.
- Added a `TAB 终端` section to the existing `/admin`: register + bind, inventory/heartbeat/frame revision view, rebind with credential rotation, suspend, and retire all use the existing admin APIs. A returned bearer credential is held only in component memory and shown once in a dismissible dialog; the UI does not persist or log it.

## Validation

- `npm run test:device-admin-api` — PASS with handler mocks: role gate, one-time token response, rebind/token rotation, suspend and inventory read.
- `npm run test:ota-api` — PASS using an ephemeral Ed25519 test key: exact-hardware release metadata, private download, SHA-256, valid signature, invalid signature rejection, and device-scoped update report.
- `npm run test:tab-firmware-core` — PASS for release metadata policy, hardware/key/path/size rejection and numeric minimum-version checks.
- `npm run test:tab-firmware-release` — PASS using an ephemeral test key: package signature self-check, cross-checkable public key, artifact digest, slot-size rejection and no private-key export.
- `npm run test:admin-firmware-release` — PASS for admin/same-origin enforcement, server signature/hash verification, private R2 write, atomic D1/audit publish, downgrade rejection and signed-metadata tamper rejection.
- `npx wrangler pages functions build functions --outdir /tmp/mac-pages-functions-build` — PASS: the new Pages Function compiles with the repository routes.
- `npm run validate:tab-partitions` — PASS: the explicit PlatformIO partition table matches the archived device layout, including `app0` at `0x10000` and `app1` at `0x150000`, each `0x140000` bytes.
- `npm run build:tab-firmware-fixed` and `npm run build:tab-firmware-online` — PASS with the preserved table; online image is 312,193 bytes of the 1,310,720-byte app slot. Both generated partition binaries match the archived table. This is local compile evidence, not a hardware flash.
- `npm run validate:m0` — PASS after migrations 0001–0006 are applied to the local SQLite validation database.
- `npm run lint` — PASS.
- Browser smoke at `/admin` — PASS for navigation to the terminal panel, registration fields, space catalog, and fail-closed runtime error. Pure Vite has no Pages Functions, so the inventory request returned unavailable and no registration/mutation occurred. Screenshot: `output/playwright/mac-m5-tab-device-admin.png`.
- Browser check at local `/admin` → `TAB 终端` — PASS for release form rendering, both file inputs, disabled submit before selection, and the explicit no-Pages-Functions unavailable state. No file was published. Screenshot: `output/playwright/mac-m5-ota-release-form.png`.

## Not verified / blocked

- No Cloudflare D1/R2 binding or `OTA_PUBLIC_KEY` is configured; no live Pages Function or private bucket was exercised.
- No approved signing key or release configuration is available. The local packager and admin publish flow are implemented but have not been run with a real key or live R2/D1. The example firmware version is intentionally non-semver; OTA builds must set numeric `x.y.z` versions.
- Release signing keys are never stored in the repository. Before use, configure `TAB_OTA_SIGNING_KEY_PEM` through fnox and configure matching `OTA_PUBLIC_KEY`, `OTA_SIGNING_KEY_ID`, private `FIRMWARE` bucket and device-pinned public key through the approved environment. Do not create a production key or publish a release until the owner authorizes its custody and scope.
- The admin UI has not been verified with a real administrator session or live D1; no device was registered from the browser.
- Device-side download, hash/signature verification, dual-slot staging, health confirmation, fallback and reporting are implemented and compile-checked only. They have not run on an ESP32. The app-level fallback does not prove bootloader rollback behavior, power-loss recovery or panel/network operation.
- The online image was not flashed. Physical hardware, live OTA, release signing, and recovery remain `NOT_TESTED` / `HARDWARE_UNVERIFIED`.
- The PlatformIO-generated table differs from the archive only if the explicit project table is removed; the preserved table intentionally has no coredump partition. No live partition table was read from the currently attached serial adapter in this session.


## Local end-to-end release validation (2026-12-08)

- Ran the existing release packager and authenticated Pages Functions against a local-only Wrangler Pages/Workers runtime with local D1/R2. The test used a generated ephemeral Ed25519 key and an unprovisioned online firmware build.
- Admin publication returned a catalogued signed release; the bound compatible device received matching version, hardware, key ID, SHA-256 and byte length. Its authenticated private download was byte-for-byte identical to the packaged firmware and passed independent length/SHA-256 checks. Anonymous access returned `401`.
- This is local integration evidence only. The ephemeral key, credentials, local D1/R2 state and Wrangler config were kept outside Git; production, approved long-lived signing key custody, hardware OTA, reboot health, fallback and physical recovery remain unverified.
