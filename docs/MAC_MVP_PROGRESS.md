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
| M1 Schedule | IN_PROGRESS / PARTIAL | Fixed weekly/odd-even/exception expansion and normalized SEIUE contract share `DailySchedule`/`displayViewModel`; added a D1-backed current-day shared snapshot read contract, with mock tests for freshness, visibility and unknown availability. No D1 persistence/import materializer, current authoritative fixed schedule or Web/TAB consumer integration yet; live SEIUE remains unverified. See [`MAC_MVP_M1_SCHEDULE.md`](MAC_MVP_M1_SCHEDULE.md). |
| M2 TAB Online | IN_PROGRESS / PARTIAL | Added bound-device config/manifest/frame/heartbeat/display-result handlers, private frame metadata schema, and explicit-font SVG→mono1 renderer. Device handler mock tests, local CJK render, firmware host tests and ESP32 compile pass. No frame producer, Cloudflare D1/R2 binding, live Workerd test, network firmware, or physical refresh yet; see [`MAC_MVP_M2_DEVICE.md`](MAC_MVP_M2_DEVICE.md). |
| M3 Events | IN_PROGRESS / PARTIAL | Added public/campus/private visibility-filtered event reads, admin-only same-origin create/cancel handlers, atomic calendar+audit writes, idempotency key, and SQL conflict triggers; `npm run test:events-api` and `npm run validate:calendar-conflicts` PASS. No identity issuer, remote D1, admin UI or TAB frame projection is configured. See [`MAC_MVP_M3_EVENTS.md`](MAC_MVP_M3_EVENTS.md). |
| M4 Booking | IN_PROGRESS / PARTIAL | Added fail-closed booking/cancel/my-bookings API and configurable policy validation; atomic D1 batch plus SQL overlap triggers, with authoritative schedule changes surfacing existing booking conflicts. Policy/API tests and two-connection SQLite conflict race pass. No school identity/session issuer, open/bookable room config, fresh D1 calendar coverage, browser QR flow or live D1 test. See [`MAC_MVP_M4_BOOKING.md`](MAC_MVP_M4_BOOKING.md). |
| M5 Ops/OTA | IN_PROGRESS / PARTIAL | Added admin device inventory/register/rebind/suspend/retire, single-show token rotation, hardware-scoped private firmware metadata/download with SHA-256 + Ed25519 verification, and OTA result reporting. Handler tests with ephemeral keys, migration validation and lint pass. No live D1/R2/key configuration, release pipeline, on-device OTA, dual-slot boot/health rollback, or hardware test; see [`MAC_MVP_M5_OPERATIONS_OTA.md`](MAC_MVP_M5_OPERATIONS_OTA.md). |
| M6 Pilot | BLOCKED / NOT_TESTED | Added [`MAC_MVP_PILOT_RUNBOOK.md`](MAC_MVP_PILOT_RUNBOOK.md) with guarded preview/pilot/rollback steps. No Cloudflare D1/R2 environment, school identity, approved current timetable, open pilot policy, installation/power approval, or authorized hardware acceptance is configured; no production deploy or physical write was performed. |

Latest pushed implementation commit: `c919ec1` (M1 shared Space Snapshot read contract). Latest documentation checkpoint: `78e1c9c` (M6 guarded pilot runbook); PR #13 remains Draft.
Production deployment and physical device write remain unauthorized and not performed. Final pilot thresholds TBD.
