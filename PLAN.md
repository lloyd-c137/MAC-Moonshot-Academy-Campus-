# MAC MVP V1.0 — Execution Plan

Updated: 2026-12-08 (Asia/Singapore)
Branch: `codex/mac-mvp-v1` · Draft PR: [#13](https://github.com/lloyd-c137/MAC-Moonshot-Academy-Campus-/pull/13)

This is the live task ledger. Status means implementation evidence, not a promise or deployment claim.

| ID | Goal | Dependencies | State | Acceptance evidence | Blockers |
|---|---|---|---|---|---|
| AUD-01 | Re-audit latest main, branch, workflows, migrations, local/remote configuration | GitHub/Cloudflare read access | PASS | Fetched `main`=`d033e7d`, PR #13 HEAD=`68d7b98`, Production Pages source=`85a1e86`; remote D1 query confirms migrations 0001–0012 and 165 spaces | Production and PR SHAs intentionally differ; see `docs/MAC_PRODUCTION_RELEASE.md` |
| AUD-02 | Security/data/firmware findings and severity register | Read-only repo and device access | PASS (local audit; external findings tracked) | `docs/MAC_MVP_M0_AUDIT.md`, `docs/MAC_MVP_ENGINEERING_CLOSURE.md`, `docs/MAC_DATA_GOVERNANCE.md`; auth, secret scan and read-only firmware checks recorded | Owner/school decisions remain in blockers |
| M0-01 | Schema, stable space identities, fail-closed authorization | Source IDs and migrations | PASS (local + production schema) | `npm run validate:m0`; migrations 0001–0012 applied locally and to Production `general`; 165 source space identities seeded; M102 revision 5/history untouched | Production identity remains undecided |
| M0-02 | Staging-only identity test path and protected Admin/Booking routes | Isolated Staging D1 + secrets | PARTIAL (local tested) | Distinct admin/member/member-2 identities, hashed 8h sessions, Secure/HttpOnly/SameSite cookie, same-origin writes, D1-backed per-IP hash rate limit, logout/revocation; `npm run test:staging-auth` | Staging D1 quota and secrets; Production school IdP remains undecided |
| M1-01 | Shared calendar, fixed schedules and temporal projections | Current approved schedule | PARTIAL | Existing local tests and prior CI; no real current school schedule imported | School-approved current timetable |
| M1-02 | Live SEIUE client credentials, pull sync, room mapping, cron and manual sync | Official authorization and credentials | IMPLEMENTED + CONTRACT TESTED (live BLOCKED) | Official-contract OAuth client, per-space map/config, fenced D1 sync, stale-cache retention, manual endpoint, five-minute Cron and Admin controls; focused contract tests | School scope/credentials/type map; see `EXT-SEIUE-01` |
| M2-01 | Continuous-online device APIs, private frame producer and firmware | Production D1/R2, provisioned device, approved key | PARTIAL | Local Pages/D1/R2 tests and online PlatformIO compile; Production D1/R2 bindings deployed, device runtime not tested | Font asset, device credential/config, signing key and hardware evidence |
| M3-01 | Event create/cancel → shared calendar → TAB revision | Authenticated Admin and D1 | PARTIAL | Existing local integration tests; remote Pages/D1 deployed but no authenticated write acceptance | Staging admin secret and isolated test fixtures |
| M4-01 | Member booking/cancel, conflict atomicity and QR path | Identity and approved booking policy | PARTIAL | Local SQLite/API race tests; remote Pages/D1 deployed but no authenticated write acceptance | Staging member secrets, identity and school policy |
| M5-01 | Signed OTA publication, authenticated download and device rollback | Approved key custody, physical device and recovery path | PARTIAL | Local signed publish/download E2E and firmware compile; no hardware boot/rollback | Key custody and physical acceptance |
| STG-01 | Isolated Cloudflare staging DB and private asset store | Separate Staging D1 and private asset store | BLOCKED (D1 quota) | Production is deployed at `mac.moonshotacademy.space` on `general`; staging Pages project is parked without D1; deployment guard forbids sharing Production DB | Dedicated Staging D1 capacity; no school data imported |
| DATA-GOV-01 | Public repository data classification and secret scan | Read-only Git history and owner policy | PARTIAL (scan complete; policy decision blocked) | `npm run audit:public-data` scans tracked source; zero high-confidence credential matches in bounded scans. Timetable exports remain in public Git/history; no visibility/files/history changed | School/owner distribution decision; see `docs/MAC_DATA_GOVERNANCE.md` |
| ADMIN-01 | Per-space source, booking policy and operations UI workflows | Admin session and server bindings | IMPLEMENTED (local API contracts tested) | Source select/map/manual sync, booking-policy approval guard, and booking operations use existing Admin surface | Authenticated browser flow awaits Staging-only secrets; booking remains closed |
| E2E-01 | Real remote schedule/event/booking/device/OTA acceptance | Production/staging authorization and fixtures | PARTIAL | Production release `85a1e86`, 12 migrations, 165 space IDs and read-only API smoke pass; no authenticated mutation performed | Current authorized timetable, identity, isolated staging fixtures and per-module prerequisites |
| REL-01 | CI-backed release candidate gate and rollback record | Candidate validation and Cloudflare evidence | PASS (repository gate) | `npm run validate:release` passed on the implementation; GitHub `main` now requires PR, one approval, strict `validate` check, resolved conversations, and disables admin bypass/force push/deletion. Cloudflare resources remain release-time checks | Production release still needs explicit authorization; this task does not deploy |
| HW-01 | Identify, provision and validate physical TAB online path | Device configuration, safe recovery and authorized write | NOT_TESTED | Read-only serial probe reports ESP32-D0WD revision 1.1; no flash/readback write | Board/panel confirmation and device config |
| M6-01 | Campus pilot and delivery | School authorization, source data, installation and ops owner | BLOCKED | Runbook exists; no pilot config or installation | School decisions in `docs/MAC_MVP_BLOCKERS.md` |

## Working rules

- Keep PR #13 in Draft and do not merge it. Do not modify Cloudflare Production settings or deploy without explicit per-action authorization.
- GitHub `main` is protected; only PR changes with required `validate` and one approval may merge. The check protects Git changes but is not itself Production authorization.
- Commit and push each validated logical milestone to `codex/mac-mvp-v1`.
- Test with synthetic data unless explicit school authorization is recorded.
- Keep local, remote staging, hardware, pilot and Production evidence separate.
- A local contract test never closes a live acceptance item; current external decisions are listed in `docs/MAC_MVP_BLOCKERS.md`.
