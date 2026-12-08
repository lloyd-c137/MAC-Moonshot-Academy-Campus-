# MAC MVP V1 — Progress
2026-12-08: Implementation branch `codex/mac-mvp-v1`, based on latest fetched `main` `d033e7ddc4e96e11b891e9a89b386336946220a3`. Authority: `docs/MAC_MVP_V1.md`. TAB migration: 17/18 archived, one private firmware dump excluded (see migration status).

## M0 implementation checkpoint

- Added initial D1 core schema and deterministic seed for all 165 existing source space IDs. Catalog rows are identity metadata only; public reads and bookings default closed. No geometry, schedules, capacities, or public permissions were inferred.
- Added fail-closed shared session/device authentication primitives. Device reads are limited to the currently bound space; role and active-state checks are server-side. No mock auth or real login issuer was added.
- Existing map/sensor modules and development-only admin writer were preserved. The legacy Week12 endpoint is historical only and is not treated as current schedule truth.
- No Cloudflare remote D1, Pages binding, school identity, production deployment, real data import, or physical TAB write was performed.
- Evidence (2026-12-08): `npm run validate:m0` PASS (165 seeded identities, restrictive defaults, binding/source uniqueness and FK integrity; auth token/scope checks PASS); `npm run lint` PASS; `npm run build` PASS. Build retains the existing Vite `__dirname` and >500 kB chunk warnings.
- Audit: [`MAC_MVP_M0_AUDIT.md`](MAC_MVP_M0_AUDIT.md).
- M0 checkpoint commit: `5186b85397c14026ce858d60d997b6fd4821f034` (pushed).

| Milestone | State | Evidence / next step |
|---|---|---|
| M0 Foundation | IN_PROGRESS / PARTIAL | Local D1 schema, 165-ID seed, fail-closed auth primitives implemented. Awaiting Cloudflare environment bindings and school identity decision; see audit. |
| M1 Schedule | IN_PROGRESS / PARTIAL | Fixed/SEIUE-normalized schedules share `DailySchedule`/`displayViewModel`; room detail consumes the shared snapshot. Admin Fixed JSON/CSV/XLSX import, authenticated persisted-rule loading, visual weekly editing, and manual rolling-window refresh use one contract. A five-minute Worker Cron coverage-extension path is implemented and tested but not active until the existing MAC D1 is bound and the Worker is deliberately deployed. Admin identity issuer, an approved current timetable, remote D1, and live SEIUE remain outstanding. See [`MAC_MVP_M1_SCHEDULE.md`](MAC_MVP_M1_SCHEDULE.md). |
| M2 TAB Online | IN_PROGRESS / PARTIAL | Added bound-device config/manifest/frame/heartbeat/display-result handlers, private frame metadata schema, explicit-font SVG→mono1 renderer, a calendar-backed full-day frame producer with SHA-256 cache invalidation, and a separate compile-ready ESP32 online target with TLS checks, change-only refresh, heartbeat and retry loop. Producer/API mocks and both firmware builds pass. Remote D1/R2/font setup, authoritative current schedule, live API and physical refresh remain outstanding; see [`MAC_MVP_M2_DEVICE.md`](MAC_MVP_M2_DEVICE.md). |
| M3 Events | IN_PROGRESS / PARTIAL | Added visibility-filtered event reads, admin-only same-origin create/cancel handlers, atomic calendar+audit writes, idempotency and SQL conflict triggers. Existing `/admin` now has create/list/cancel UI using these endpoints and Asia/Shanghai input. API handler and conflict tests pass; browser verified the UI and safely detected the unavailable Pages Functions runtime. No identity issuer, remote D1, authenticated browser write, or deployed TAB frame verification is configured. See [`MAC_MVP_M3_EVENTS.md`](MAC_MVP_M3_EVENTS.md). |
| M4 Booking | IN_PROGRESS / PARTIAL | Added fail-closed booking/cancel/my-bookings API, configurable policy validation, a user-facing `/booking?space=...` flow, and a room-specific QR embedded in TAB mono1 frames. QR destination participates in frame and projection revisions. Policy/API/client tests and SQLite conflict race pass. No school identity/session issuer, open/bookable room config, fresh D1 coverage, physical QR scan or live D1 browser write. See [`MAC_MVP_M4_BOOKING.md`](MAC_MVP_M4_BOOKING.md). |
| M5 Ops/OTA | IN_PROGRESS / PARTIAL | Includes protected device lifecycle and firmware publish UI/API; host-side release packaging signs hardware/version/hash/length policy, private R2 + atomic D1 publication, and online ESP32 signed staged OTA with app-level health confirmation/fallback. Focused packaging, publisher, OTA API/core tests and online PlatformIO compile pass. No approved signing key, live D1/R2, physical OTA/rollback, or hardware test; see [`MAC_MVP_M5_OPERATIONS_OTA.md`](MAC_MVP_M5_OPERATIONS_OTA.md). |
| M6 Pilot | BLOCKED / NOT_TESTED | Added [`MAC_MVP_PILOT_RUNBOOK.md`](MAC_MVP_PILOT_RUNBOOK.md) with guarded preview/pilot/rollback steps. No Cloudflare D1/R2 environment, school identity, approved current timetable, open pilot policy, installation/power approval, or authorized hardware acceptance is configured; no production deploy or physical write was performed. |

Earlier reference checkpoints (superseded by the dated updates below): `c919ec1` (M1 shared Space Snapshot read contract) and `78e1c9c` (M6 guarded pilot runbook). PR #13 remains Draft. The current room-detail/device-display integration and online firmware target remain partial pending live storage, release key provisioning, and hardware acceptance.
Production deployment and physical device write remain unauthorized and not performed. Final pilot thresholds TBD.

## 2026-12-08 integration validation

- M1 fixed import continuation — API [`d79c944`](https://github.com/lloyd-c137/MAC-Moonshot-Academy-Campus-/commit/d79c944995a54e4f6448a5e82178c374d53999ea) and Admin UI [`9013334`](https://github.com/lloyd-c137/MAC-Moonshot-Academy-Campus-/commit/9013334cc6f66c8348a11e153123d2378aea1fe9), both pushed on `codex/mac-mvp-v1`: import requires admin session and same-origin POST, previews shared-calendar overlaps plus exact `import_revision`, then writes source/rules/exceptions/materialized calendar/audit atomically. Its SQLite test applies every migration to the exact batch SQL, repeats the import to check idempotence, and verifies the conflict trigger flags an overlapping booking. Browser verified Fixed JSON upload/preview flow and the explicit Pages Functions runtime limitation; no write occurred. No remote D1/current timetable/hardware write/production deployment.
- M1 persistence integrity follow-up — commit [`5224560`](https://github.com/lloyd-c137/MAC-Moonshot-Academy-Campus-/commit/52245609f32a170eb39c26bff99f65ac890d2474), pushed: migration `0008_fixed_schedule_anchor.sql` stores schedule valid range, Monday week anchor, and anchor parity beside the materialized coverage. `test:fixed-schedule-import`, `validate:m0` (applies migrations), `lint`, `build`, and `git diff --check` PASS.
- M1 stored-rule refresh follow-up: migration `0009_schedule_exception_rule_reference.sql` persists the rule ID for cancel/move/replace exceptions; the shared importer now rehydrates a normalized Fixed Schedule document from D1 and shares one atomic write helper for initial import and refresh. Authenticated `POST /api/admin/schedules/refresh` and an Admin action re-materialize an explicit 1–31 day window from stored rules without replacing them. The focused test verifies semantic-revision round-trip, moved-room/parity behavior, auth, import/refresh SQL against all migrations in SQLite, and no duplicate rows on repeated refresh. `npm run test:fixed-schedule-import`, `npm run lint`, and `npm run build` PASS; build has the existing Vite `__dirname` and large-chunk warnings. This is manual refresh only; no Cron, remote D1, production, or device verification.
- M1 fixed CSV/XLSX ingestion: `/admin` accepts JSON, `MAC Fixed Schedule CSV v1`, and the matching two-sheet XLSX template through the same normalized Fixed document, preview, conflict analysis, and atomic import path. CSV handles quoted fields and rejects malformed metadata, columns, and cross-room rows. XLSX accepts ISO text dates and Excel time-of-day serials, rejects formulas/unsupported cells, and uses a dynamically loaded `fflate` reader with a small OOXML allowlist and compressed/expanded size limits. ExcelJS was removed after `bun audit` showed vulnerable transitive ZIP dependencies. Equivalent CSV/XLSX/JSON fixtures produce identical semantic revisions. Browser upload showed the parsed room, rule count, and coverage; preview correctly reported that pure Vite does not host Pages Functions and wrote nothing. `test:fixed-schedule-import`, `lint`, `build`, `test:space-calendar`, `test:space-snapshot`, and `validate:m0` pass after this dependency change. The historical Week 12 reconstruction remains unapproved as current schedule truth. Weekly editor, scheduled refresh, remote D1/admin identity, and an approved current schedule remain open.
- M1 weekly editor: the Admin schedule form presents a Monday–Sunday rule board with inline weekday/title/time/parity/effective-date edits, add/remove recurring rules, and a date-exception composer for cancel/move/replace/add. Edits invalidate the prior import preview and still use the existing shared-calendar conflict preview and atomic commit endpoint. Browser exercised XLSX load → add weekly rule → add cancellation; displayed 2 rules/1 exception with no browser console errors. The pure Vite preview request returned the expected Pages Functions 404, so no data was written. See the screenshot in [`MAC_MVP_M1_SCHEDULE.md`](MAC_MVP_M1_SCHEDULE.md).
- M1 persisted schedule editing: added admin-only `GET /api/admin/schedules/fixed?roomId=...` to rehydrate rules, exceptions, teaching-week anchor, and source metadata from existing shared calendar storage; the response checks the normalized semantic revision. The Admin form can load that document into the weekly editor, after which changes still use the existing preview/atomic import flow. Focused import test verifies authenticated read, invalid scope rejection, and a semantic revision round-trip. Browser confirmed that pure Vite's SPA fallback is reported as a Pages Functions runtime limitation, with no write. Remote D1/admin-session browser validation remains unavailable in this checkout.

- Room detail now reads the current-day shared Space Snapshot, with server-selected course emphasis, privacy-filtered activity, plan availability, and explicit unknown state when the calendar backend is unavailable. The historical Week 12 API now returns 410; source files stay archived.
- TAB mono1 rendering now consumes the same activity and availability projection, and the visible frame revision changes when those values change. Local 800×480 rendering and frame determinism passed.
- Added a continuous-online ESP32 target with host polling/retry/version contract tests. The fixed-frame target was the default at this checkpoint; see the 2026-12-08 follow-up below for the corrected default. No flash, live network request, D1/R2 binding, or physical refresh occurred.
- TAB manifest now calls a shared-calendar frame producer that materializes a complete day timeline to private D1/R2, keyed by display-affecting input hash and frame revision; new migration `0007` adds that cache key. It does not imply remote bindings, font upload or current schedule data are configured.
- Checks run: `test:device-api`, `test:device-frame-producer`, `test:epaper-render`, `test:space-snapshot`, `test:tab-firmware-core`, `validate:spatial`, `test:week12-retired`, `test:space-calendar`, `test:events-api`, `test:bookings-api`, `test:ota-api`, `test:device-admin-api`, `validate:calendar-conflicts`, `validate:m0`, `lint`, `build`, and `git diff --check` — PASS. Existing Vite native `__dirname` and large-chunk warnings remain.
- Browser check: local room detail route rendered the shared-snapshot unavailable state with zero console errors; this is expected while local Pages D1 bindings are absent.

## 2026-12-08 — M1 scheduled Fixed coverage extension

- Added `workers/schedule-cron.ts` with a five-minute Cloudflare Worker Cron entrypoint and shared `functions/_shared/scheduledFixedScheduleRefresh.ts` service. It rehydrates stored Fixed rules and exceptions, extends only valid sources whose Shanghai-local 31-day materialization window is due, and uses the same atomic calendar write helper as the Admin refresh. Existing coverage is a no-op; failures preserve cached calendar rows and set the source stale, which keeps booking fail-closed. Cron activity is audited as a system actor.
- Added `wrangler.schedule-cron.toml.example`; its D1 ID is intentionally a placeholder because this checkout has no verified MAC D1 binding. No resource was configured or deployed. This is Fixed coverage extension only; no live SEIUE sync is claimed.
- Validation: `npm run test:schedule-cron`, `npm run test:fixed-schedule-import`, `npm run test:space-calendar`, `npm run test:space-snapshot`, `npm run validate:m0`, `npm run lint`, and `npm run build` PASS. Build still reports the pre-existing Vite `__dirname` and >500 kB chunk warnings. Remote D1, deployed Cron, admin session issuance, live SEIUE and current approved timetable remain NOT_TESTED/BLOCKED.

## 2026-12-08 — M3 Events admin workflow

- Added create/list/cancel controls to the existing `/admin` using the already implemented shared-calendar event API. Event time inputs are explicitly Asia/Shanghai and serialized to UTC; create remains admin/session protected, idempotent, same-origin, and server conflict-checked. No second event store or mock auth was introduced.
- Browser at `/admin` verified section navigation, form fields, M104 selection, China-time to UTC request normalization, and the no-Pages-Functions fallback. GET and POST reached the local Vite fallback; the UI exposed unavailable state and no event was written. Screenshot: `output/playwright/mac-m3-events-admin-panel.png`.
- M3 tests `npm run test:events-api` and `npm run validate:calendar-conflicts`, plus `npm run lint` and `npm run build`, are the required checks for this UI change. Remote D1, real administrator session and persisted create/cancel remain NOT_TESTED.

## 2026-12-08 — M4 user booking flow

- Added a booking entry to each room detail and `/booking?space=<id>` page using the existing shared-calendar API. It supports Shanghai-local start/end input, idempotent submission, private “my bookings” listing, and owner-checked cancellation. The page explicitly says a booking exists only after server confirmation; closed room policies, missing fresh schedule coverage, and absent identity configuration remain fail-closed.
- Added a focused client test for timezone-independent conversion and status messaging. QR initiation from TAB and authenticated live persistence remain not implemented/NOT_TESTED; local Vite does not execute Pages Functions.

## 2026-12-08 — M5 TAB device administration UI

- Added a section inside existing `/admin` for TAB inventory and lifecycle operations, reusing the current admin APIs: register + bind, heartbeat/frame revision display, rebind with credential rotation, suspend, and retire. The one-time token is held in component memory, shown once, and never written to local storage/config.
- Browser verified navigation, form/catalog rendering and unavailable state under local Vite; the Pages Function request failed closed and no device mutation occurred. Screenshot: `output/playwright/mac-m5-tab-device-admin.png`.
- `test:device-admin-api`, `test:ota-api`, `validate:m0`, `lint`, `build`, and `git diff --check` PASS. Remote D1/R2/admin identity, device registration from browser, physical OTA and hardware recovery remain unverified.

## 2026-12-08 — M4 TAB booking QR

- Added a room-bound `/booking?space=<id>` QR to the shared 800×480 mono1 display frame. The device manifest derives the link from its same-origin request and the authenticated space binding; no device token is placed in the QR.
- Added the destination to display-frame and timeline projection revisions, and bumped the renderer version to invalidate old cached frames. The existing display SVG and rasterizer remain the only frame rendering path.
- Verification: `test:epaper-render`, `test:device-frame-producer`, `lint`, `build`, and `wrangler pages functions build functions --outdir /tmp/mac-pages-functions-build` PASS. The rendering tests verify QR module output, mono1 image size/hash determinism, and booking URL cache invalidation. Physical scan and live D1/R2 generation are not tested.

## 2026-12-08 — M5 signed OTA device updater

- Added device-side release policy checks and Ed25519 verification to the existing continuous-online ESP32 target. It downloads into the inactive OTA slot, verifies response metadata, exact length, staged-image SHA-256 and signature, persists the target/previous slot, and reboots only after validation.
- The new image confirms health after a successful shared-calendar refresh/unchanged cycle. If that cycle does not succeed, it allows one retry and then selects the previous OTA slot. This is an application-level fallback implementation; bootloader rollback behavior and power-loss recovery remain unverified on hardware.
- Added guardrails against reinstalling the currently running release when the server report is delayed, update polling while an OTA result report is queued, and repeated retries of a release rejected for policy/signature reasons. OTA remains disabled unless hardware model, numeric firmware version, signing key ID and public trust key are explicitly configured.
- Verification: `npm run test:tab-firmware-core`, `npm run test:ota-api`, `npm run test:device-api`, `npm run test:device-frame-producer -- '/System/Library/Fonts/Hiragino Sans GB.ttc'`, `npm run build:tab-firmware-online`, `npm run lint`, `npm run build`, and `git diff --check` PASS. The app build retains its existing `__dirname` and large-chunk warnings. No device flash, live network, production binding or deployment was performed.

## 2026-12-08 — M5 signed release packaging and publication

- Added a local release packager that consumes the online firmware binary and a signing key injected as `TAB_OTA_SIGNING_KEY_PEM`, validates numeric release/version policy and slot capacity, signs canonical metadata with Ed25519, self-verifies, and writes `firmware.bin` plus `release.json`. It never outputs private-key material.
- Added admin-only same-origin multipart publish API and a release upload form within the existing TAB admin section. The server verifies the exact firmware hash and signed metadata, requires matching `OTA_SIGNING_KEY_ID`, stages the artifact in private R2, then atomically inserts the release and audit row into D1. Monotonic per-hardware versions prevent publishing a downgrade; failed DB writes attempt object cleanup.
- Device and server now verify the same canonical signed metadata fields (`version`, `hardware_model`, `sha256`, `byte_length`, `minimum_version`, `signing_key_id`), preventing those release fields from being changed independently of the signed binary.
- Tests run: `test:tab-firmware-release`, `test:admin-firmware-release`, `test:ota-api`, `test:tab-firmware-core`, `build:tab-firmware-online`, `lint`, `build`, and `git diff --check`. No real release key, live D1/R2 publish, device flash, production deployment, or hardware OTA was exercised.

## 2026-12-08 — M5 preserve the TAB OTA partition layout

- Added an explicit `firmware/tab/partitions_mac_tab.csv` derived from the archived device partition table and applied it to both PlatformIO environments. This keeps the two 1,310,720-byte OTA slots at `0x10000` and `0x150000` and avoids silently adding a different SPIFFS/coredump layout in a later USB build.
- `npm run validate:tab-partitions` compares the CSV to the archived binary and any generated demo/online partition binaries; all entries match. `npm run build:tab-firmware-fixed`, `npm run build:tab-firmware-online`, `npm run lint`, and `git diff --check` PASS. Online image remains 312,193 bytes.
- This validates the source/archive/build layout only. The currently attached USB serial adapter was not queried or flashed; live device layout, OTA, and rollback remain NOT_TESTED.

## 2026-12-08 — M2 isolated device API runtime integration

- Exercised Pages Functions in an isolated local Wrangler Pages/Workers runtime with local D1/R2 state, a local-only M123 device fixture, a synthetic `fixed + demo` schedule source, and a locally uploaded test font. No production bindings or authoritative school data were involved.
- End-to-end device manifest returned six contiguous full-day frames. All six were downloaded through the authenticated frame route and independently checked for the expected 48,000-byte payload and SHA-256; heartbeat succeeded.
- Fixed frame URL construction so `sha256:<digest>` retains its literal colon and matches the authenticated route. Producer/API regression tests now assert this contract.
- Focused runtime scope only: firmware execution, physical refresh, real school schedule, Cloudflare production bindings, and hardware/network recovery remain NOT_TESTED. M2 remains PARTIAL.

## 2026-12-08 — M2 online firmware build is now the default

- Changed `platformio.ini` so an unqualified PlatformIO build selects `esp32l_f53_online`. The fixed-frame build command now selects `esp32l_f53_demo` explicitly; `build:tab-firmware-demo` is the documented name while the previous command remains a compatibility entry point.
- Validation: `npm run validate:tab-partitions` and `npm run build:tab-firmware-demo` passed; an unqualified `uvx --from platformio platformio run -d firmware/tab` selected and built `esp32l_f53_online` successfully (312,193 / 1,310,720 app-slot bytes). `npm run lint`, `npm run build`, and `git diff --check` passed.
- This prevents the routine/default firmware build from silently producing the frozen demo frame. Online firmware still requires local provisioning and remains unflashed; no device or production configuration was changed.

## 2026-12-08 — M3 event-to-TAB local runtime validation

- Local Wrangler Pages/Workers + D1/R2 test with isolated synthetic admin/device credentials proved event create → shared calendar/public event read → device manifest/frame revision update. Idempotent replay did not duplicate; overlapping event returned 409; cancellation removed the public event and its frame boundary.
- The first integration run exposed false conflicts when source schedule rows used `+08:00` while API writes used UTC `Z`. Added migration `0010_calendar_conflicts_compare_instants.sql` and SQLite regression coverage for timezone-normalized overlap, adjacency, source schedule precedence, and concurrent bookings. No overlap policy was relaxed.
- `test:device-frame-producer`, `test:events-api`, `test:bookings-api`, `validate:calendar-conflicts`, `validate:m0`, `lint`, `build`, and `git diff --check` PASS. Production D1/R2, school identity, actual schedule and physical TAB refresh remain NOT_TESTED.

## 2026-12-08 — M4 booking-to-TAB local runtime validation

- Isolated Pages/Workers+D1/R2 integration with synthetic verified-member sessions, a second member and an explicitly local-only M123 booking policy proved booking → shared calendar → owner-only list/cancel → TAB manifest/frame boundaries. Same-user idempotency replay was stable; cross-user key reuse was rejected; another member could not read or cancel the booking.
- Two simultaneous requests for one open interval returned exactly one `201` and one `409`; the device timeline showed reservation boundaries and removed them after owner cancellation.
- Existing `test:bookings-api`, `test:booking-policy`, SQLite concurrent conflict validation, local event→frame tests, `validate:m0`, `lint`, and `build` pass. This does not authorize any real room policy or prove production identity, remote D1/R2, QR scanning, or physical display refresh.


## 2026-12-08 — M5 local signed OTA publication → authenticated device download

- Exercised the existing release packager, admin publish endpoint, device firmware manifest, and private firmware download together in a local Wrangler Pages/Workers runtime backed by local D1/R2. Used an ephemeral Ed25519 key and the unprovisioned online firmware image; local-only credentials, key material, database, and objects remained under `/tmp` and were not committed.
- The release was signed and catalogued, the compatible bound-device fixture received the update metadata, and its authenticated download matched the complete artifact byte-for-byte, including length and SHA-256. The anonymous firmware URL returned `401`.
- Runtime E2E: PASS, local-only. Production D1/R2, approved key custody, Cloudflare deployment, device flash, OTA boot/health/fallback, and physical recovery remain NOT_TESTED / HARDWARE_UNVERIFIED.

## 2026-12-08 — PR validation workflow

- Added a single GitHub Actions workflow for the existing schedule, shared-calendar, event, booking, device, OTA, M0 authorization/schema, web typecheck/build, and online firmware compile commands. It uses the checked-in Bun lockfile and read-only repository permissions; it does not deploy or access secrets.
- Hosted GitHub Actions runs for both the branch push and PR passed: lockfile install, schedule/calendar, events/bookings/devices/OTA, M0 schema/auth invariants, TypeScript, web build, and online firmware compile. No deployment or secrets were used.
