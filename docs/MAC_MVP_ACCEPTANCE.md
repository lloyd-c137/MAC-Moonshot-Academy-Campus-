# MAC MVP V1.0 — Acceptance Ledger

Updated: 2026-12-08 (Asia/Singapore)
Evidence is classified as `IMPLEMENTED`, `TESTED`, `VERIFIED_ON_HARDWARE`, `VERIFIED_IN_STAGING`, `VERIFIED_IN_PRODUCTION`, `BLOCKED`, or `NOT_TESTED`.

| ID | Acceptance target | State | Evidence / limitation |
|---|---|---|---|
| G1-01 | Shared calendar projection, conflict checks, schedule/event/booking/device contracts | TESTED (local) | Existing focused API, SQLite concurrency and local Pages runtime tests; no remote D1. |
| G1-02 | Staging-only authentication: fixed test personas, secure hashed sessions, expiry, logout, role gate and brute-force throttling | TESTED (local contract; browser on earlier baseline) | Latest focused regression covers distinct stable admin/member/member-2 personas, role isolation, fail-closed environment/secrets, body bound, expiry/revocation and rate limiting. No remote Staging config. |
| G1-03 | Production identity and school role mapping | BLOCKED | Approved school IdP and verified claims not selected. |
| G1-04 | Current authoritative schedule | BLOCKED | Week 12 is historical/inferred; source course data not imported. |
| G1-05 | Public repository does not expose data classified private | BLOCKED | Source files are tracked in a public Git repository. They are not client/public static bundle inputs. Owner must decide repo visibility/history remedy before further sharing. |
| G1-06 | Per-space SEIUE source sync into the Shared Space Calendar | IMPLEMENTED + CONTRACT TESTED (local); live BLOCKED | `test:seiue`, `test:seiue-sync`, `validate:seiue-sql`, and `test:admin-workflows` pass against synthetic official-shape fixtures, a service fake, and the exact extracted upsert on SQLite. No authorized tenant credentials, mapping or live API call. |
| G2-01 | Isolated remote Cloudflare D1 | VERIFIED_IN_STAGING | Owner-authorized `general` D1 created in APAC; all 12 migrations applied and a remote read-only query confirms 165 seeded space identities. UUID is stored only in ignored local config. |
| G2-02 | Private Staging R2 | IMPLEMENTED | Private bucket `mac-mvp-staging` exists and is bound in the isolated Pages config; object-level runtime access remains untested. |
| G2-03 | Pages Preview environment with DB/R2 bindings, runtime auth, schedule imports, events, bookings, device frames and OTA | PARTIAL (read-only remote smoke) | Isolated `mac-mvp-staging` deployment responds over HTTPS; anonymous auth introspection and fail-closed Admin/Device APIs pass. All 12 migrations applied to `general`; authenticated flows, writes, R2 objects, Cron and OTA are not tested because Staging secrets/fixtures are not configured. |
| G2-04 | Reproducible isolated Staging deployment preparation | VERIFIED_IN_STAGING (deployment path) | Guarded deploy script migrated D1 `general`, built the app and deployed project `mac-mvp-staging`; read-only smoke passed. Production `mac-github` remains untouched. |
| G3-01 | Physical TAB online connection and display refresh | NOT_TESTED | Serial chip query only; no flash, credentials, display refresh, heartbeat, QR scan or reconnect proof in this acceptance run. |
| G3-02 | Signed OTA on device including boot confirmation and rollback | NOT_TESTED | Release publish/download works in local runtime; physical bootloader/rollback not proven. |
| G4-01 | Approved school pilot space/data/identity/installation | BLOCKED | See `docs/MAC_MVP_BLOCKERS.md` `PILOT-01`. |
| G5-01 | Production deployment and operational readiness | NOT_TESTED / NOT_AUTHORIZED | No production binding, migration or deployment was performed. |

## Focused regression evidence (2026-12-08)

Passed on the implementation branch: `test:staging-auth`, `test:m0-auth`, `validate:m0`, `test:tab-schedule`, `test:space-calendar`, `test:fixed-schedule-import`, `test:space-snapshot`, `test:schedule-cron`, `test:seiue`, `test:seiue-sync`, `test:admin-workflows`, `test:events-api`, `test:bookings-api`, `validate:calendar-conflicts`, `test:device-api`, `test:device-frame-producer -- '/System/Library/Fonts/Hiragino Sans GB.ttc'`, `test:device-admin-api`, `test:ota-api`, `test:admin-firmware-release`, `test:tab-firmware-release`, `test:tab-firmware-core`, `test:epaper-render -- '/System/Library/Fonts/Hiragino Sans GB.ttc'`, `test:booking-policy`, `test:booking-client`, `validate:spatial`, `validate:review`, `validate:nav-grid`, `validate:staging-config`, `audit:public-data`, `validate:tab-partitions`, `lint`, `build`, `npm exec --yes --package=bun -- bun audit`, and Pages Functions compilation. The first device-render invocations omitted shell quotes around the CJK font path and failed to resolve the argument; reruns with the documented quoted path passed. Hardware preflight compile and serial discovery are recorded in `docs/MAC_TAB_HARDWARE_READINESS.md`. This evidence is local/synthetic and does not establish remote Staging, hardware, pilot, or Production acceptance.

## Current gate summary

- Gate 1 Local Engineering Ready: **PARTIAL**. Locally auditable P0/P1 security/data/firmware review is closed; new source/Admin workflows have contract tests. Production IdP, public timetable governance, remote DB integration and current approved timetable remain open.
- Gate 2 Staging Ready: **PARTIAL**. Dedicated Pages deployment and read-only smoke pass; authenticated Admin/Booking/device/R2/Cron/OTA acceptance awaits Staging secrets and test fixtures.
- Gate 3 Hardware Ready: **NOT_TESTED**.
- Gate 4 Campus Pilot Ready: **BLOCKED** by school approvals and prerequisites.
- Gate 5 Production Ready: **NOT_TESTED / NOT_AUTHORIZED**.

No result here treats compilation, local runtime or a Git preview deployment as remote Staging or hardware acceptance.
