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
| G2-01 | Production Cloudflare D1 | VERIFIED_IN_PRODUCTION (read-only binding) | `general` is bound to `mac-github`; all 12 migrations applied and remote query confirms 165 seeded space identities. No course/booking/user data imported. |
| G2-02 | Private Production R2 | IMPLEMENTED | Private bucket `mac-production` is bound as `FRAMES` and `FIRMWARE`; empty; object-level runtime test not performed. |
| G2-03 | Production Pages app/API with database and fail-closed access | PARTIAL (read-only production smoke) | `mac.moonshotacademy.space` returns 200; `/api/auth/me` returns unauthenticated; Admin/Device APIs return 401 rather than 503; M104 snapshot is privacy-filtered 404. No authenticated writes, schedules, R2 objects, Cron or OTA tested. |
| G2-04 | Reproducible isolated Staging deployment preparation | PARTIAL / BLOCKED | Staging Pages project is parked without a D1 so Production `general` is not shared. Deploy validator now forbids binding Staging to `general`; separate D1 capacity is still needed. |
| G3-01 | Physical TAB online connection and display refresh | NOT_TESTED | Serial chip query only; no flash, credentials, display refresh, heartbeat, QR scan or reconnect proof in this acceptance run. |
| G3-02 | Signed OTA on device including boot confirmation and rollback | NOT_TESTED | Release publish/download works in local runtime; physical bootloader/rollback not proven. |
| G4-01 | Approved school pilot space/data/identity/installation | BLOCKED | See `docs/MAC_MVP_BLOCKERS.md` `PILOT-01`. |
| G5-01 | Production deployment and operational readiness | PARTIAL | User-authorized release `85a1e86` is live at the existing custom domain with D1/R2 bindings. Full Production readiness is not established: no IdP, current authorized schedule, enabled public-room policy, font object, Cron, backup/rollback rehearsal or hardware acceptance. |

## Focused regression evidence (2026-12-08)

Passed on the implementation branch: `test:staging-auth`, `test:m0-auth`, `validate:m0`, `test:tab-schedule`, `test:space-calendar`, `test:fixed-schedule-import`, `test:space-snapshot`, `test:schedule-cron`, `test:seiue`, `test:seiue-sync`, `test:admin-workflows`, `test:events-api`, `test:bookings-api`, `validate:calendar-conflicts`, `test:device-api`, `test:device-frame-producer -- '/System/Library/Fonts/Hiragino Sans GB.ttc'`, `test:device-admin-api`, `test:ota-api`, `test:admin-firmware-release`, `test:tab-firmware-release`, `test:tab-firmware-core`, `test:epaper-render -- '/System/Library/Fonts/Hiragino Sans GB.ttc'`, `test:booking-policy`, `test:booking-client`, `validate:spatial`, `validate:review`, `validate:nav-grid`, `validate:staging-config`, `audit:public-data`, `validate:tab-partitions`, `lint`, `build`, `npm exec --yes --package=bun -- bun audit`, and Pages Functions compilation. The first device-render invocations omitted shell quotes around the CJK font path and failed to resolve the argument; reruns with the documented quoted path passed. Hardware preflight compile and serial discovery are recorded in `docs/MAC_TAB_HARDWARE_READINESS.md`. This evidence is local/synthetic and does not establish remote Staging, hardware, pilot, or Production acceptance.

## Current gate summary

- Gate 1 Local Engineering Ready: **PARTIAL**. Locally auditable P0/P1 security/data/firmware review is closed; new source/Admin workflows have contract tests. Production IdP, public timetable governance, remote DB integration and current approved timetable remain open.
- Gate 2 Staging Ready: **BLOCKED** until an isolated Staging D1 is available. Production at the existing domain has separate Pages bindings and a read-only smoke pass.
- Gate 3 Hardware Ready: **NOT_TESTED**.
- Gate 4 Campus Pilot Ready: **BLOCKED** by school approvals and prerequisites.
- Gate 5 Production Ready: **PARTIAL**. A limited, explicitly authorized Production publish is live; the broader operational gate remains unmet.

No result here treats compilation, local runtime or a Git preview deployment as Production operational readiness or hardware acceptance.
