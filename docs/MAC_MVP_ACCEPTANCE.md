# MAC MVP V1.0 — Acceptance Ledger

Updated: 2026-12-08 (Asia/Singapore)
Evidence is classified as `IMPLEMENTED`, `TESTED`, `VERIFIED_ON_HARDWARE`, `VERIFIED_IN_STAGING`, `VERIFIED_IN_PRODUCTION`, `BLOCKED`, or `NOT_TESTED`.

| ID | Acceptance target | State | Evidence / limitation |
|---|---|---|---|
| G1-01 | Shared calendar projection, conflict checks, schedule/event/booking/device contracts | TESTED (local) | Existing focused API, SQLite concurrency and local Pages runtime tests; no remote D1. |
| G1-02 | Staging-only authentication: fixed test personas, secure hashed sessions, expiry, logout, role gate and brute-force throttling | TESTED (local runtime + browser) | Local D1 migrations 0001–0011 and Pages Functions; admin secret opened `/admin`, cookie attributes checked, logout API and role-bound identities tested. No remote Staging identity config yet. |
| G1-03 | Production identity and school role mapping | BLOCKED | Approved school IdP and verified claims not selected. |
| G1-04 | Current authoritative schedule | BLOCKED | Week 12 is historical/inferred; source course data not imported. |
| G1-05 | Public repository does not expose data classified private | BLOCKED | Source files are tracked in a public Git repository. They are not client/public static bundle inputs. Owner must decide repo visibility/history remedy before further sharing. |
| G2-01 | Isolated remote Cloudflare D1 | BLOCKED | Account limit rejected creation of `mac-mvp-staging`; no unrelated DB was altered. |
| G2-02 | Private Staging R2 | IMPLEMENTED | Bucket `mac-mvp-staging` exists; no app binding/upload test until D1 and Pages Preview config are ready. |
| G2-03 | Pages Preview environment with DB/R2 bindings, runtime auth, schedule imports, events, bookings, device frames and OTA | NOT_TESTED | Existing PR preview is Git-backed, but has no staging D1 binding; Pages project production settings were downloaded read-only and show only build config/skip-install var. |
| G3-01 | Physical TAB online connection and display refresh | NOT_TESTED | Serial chip query only; no flash, credentials, display refresh, heartbeat, QR scan or reconnect proof in this acceptance run. |
| G3-02 | Signed OTA on device including boot confirmation and rollback | NOT_TESTED | Release publish/download works in local runtime; physical bootloader/rollback not proven. |
| G4-01 | Approved school pilot space/data/identity/installation | BLOCKED | See `docs/MAC_MVP_BLOCKERS.md` `PILOT-01`. |
| G5-01 | Production deployment and operational readiness | NOT_TESTED / NOT_AUTHORIZED | No production binding, migration or deployment was performed. |

## Focused regression evidence (2026-12-08)

Passed on the implementation branch: `npm run test:staging-auth`, `npm run validate:m0`, `npm run test:tab-schedule`, `npm run test:fixed-schedule-import`, `npm run test:events-api`, `npm run test:bookings-api`, `npm run validate:calendar-conflicts`, `npm run test:device-api`, `npm run test:ota-api`, `npm run test:admin-firmware-release`, `npm run validate:spatial`, `npm run validate:review`, `npm run lint`, `npm run build`, and `npm exec --yes --package=bun -- bun audit`. Local browser flow verified protected `/admin`, staging admin login, member-role rejection for admin access, and logout. The tests do not establish remote Staging, hardware, pilot, or Production acceptance.

## Current gate summary

- Gate 1 Local Engineering Ready: **PARTIAL**. Existing local MVP flows and focused regression suites pass; staging login just added and is locally exercised. Full independent security review remains in progress.
- Gate 2 Staging Ready: **BLOCKED** by Cloudflare D1 quota. R2 exists but is not an application binding.
- Gate 3 Hardware Ready: **NOT_TESTED**.
- Gate 4 Campus Pilot Ready: **BLOCKED** by school approvals and prerequisites.
- Gate 5 Production Ready: **NOT_TESTED / NOT_AUTHORIZED**.

No result here treats compilation, local runtime or a Git preview deployment as remote Staging or hardware acceptance.
