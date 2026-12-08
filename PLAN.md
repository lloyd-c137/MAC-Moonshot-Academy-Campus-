# MAC MVP V1.0 — Execution Plan

Updated: 2026-12-08 (Asia/Singapore)
Branch: `codex/mac-mvp-v1` · Draft PR: [#13](https://github.com/lloyd-c137/MAC-Moonshot-Academy-Campus-/pull/13)

This is the live task ledger. Status means implementation evidence, not a promise or deployment claim.

| ID | Goal | Dependencies | State | Acceptance evidence | Blockers |
|---|---|---|---|---|---|
| AUD-01 | Re-audit latest main, branch, workflows, migrations, local/remote configuration | GitHub access | PASS | Fetched `origin/main` (`d033e7d`) and implementation branch (`0117748`); clean tree before work; PR #13 remains open Draft, CLEAN | — |
| AUD-02 | Security/data/firmware findings and severity register | Read-only repo and device access | IN_PROGRESS | `docs/MAC_MVP_M0_AUDIT.md`; added staging auth protections; public schedule-source exposure and D1 quota are recorded in `docs/MAC_MVP_BLOCKERS.md` | Identity decision, public-data governance, remote resources |
| M0-01 | Schema, stable space identities, fail-closed authorization | Source IDs and migrations | PASS (local) | `npm run validate:m0`; migrations 0001–0011 apply in local D1; M102 revision 5/history untouched | No Cloudflare staging D1 yet |
| M0-02 | Staging-only identity test path and protected Admin/Booking routes | Preview D1 + isolated secrets | PARTIAL | staging/member secrets bind roles server-side; hashed 8h sessions, secure cookie, same-origin writes, per-IP hash rate limit, logout; `npm run test:staging-auth`; local Pages browser flow | Remote D1 quota, preview bindings/secrets; school IdP remains undecided |
| M1-01 | Shared calendar, fixed schedules and temporal projections | Current approved schedule | PARTIAL | Existing local tests and prior CI; no real current school schedule imported | School-approved current timetable |
| M1-02 | Live SEIUE client credentials, pull sync, room mapping, cron and manual sync | Official authorization, credentials and a verified allowed API contract | BLOCKED (live) | Existing normalized adapter is retained; no live endpoint or credential claim | See blocker `EXT-SEIUE-01` |
| M2-01 | Continuous-online device APIs, private frame producer and firmware | Preview D1/R2, provisioned device, approved key | PARTIAL | Local Pages/D1/R2 tests and online PlatformIO compile from checkpoint | Remote bindings and hardware evidence |
| M3-01 | Event create/cancel → shared calendar → TAB revision | Authenticated Admin and D1 | PARTIAL | Existing local integration tests; no remote staging | Remote D1 and test login secret |
| M4-01 | Member booking/cancel, conflict atomicity and QR path | Identity and approved booking policy | PARTIAL | Local SQLite/API race tests; no remote D1, IdP or approved room policy | Identity, remote D1, school policy |
| M5-01 | Signed OTA publication, authenticated download and device rollback | Approved key custody, physical device and recovery path | PARTIAL | Local signed publish/download E2E and firmware compile; no hardware boot/rollback | Key custody and physical acceptance |
| STG-01 | Isolated Cloudflare staging DB and private asset store | Cloudflare D1 account capacity, Pages preview bindings | PARTIAL | New private R2 bucket `mac-mvp-staging`; D1 creation attempted in MAC account and rejected at account database limit; no production binding changed | `STG-CF-01` |
| E2E-01 | Real remote staging schedule/event/booking/device/OTA acceptance | STG-01 plus identity and fixtures | NOT_STARTED | No remote mutation performed | STG-CF-01 and per-module prerequisites |
| HW-01 | Identify, provision and validate physical TAB online path | Device configuration, safe recovery and authorized write | NOT_TESTED | Read-only serial probe reports ESP32-D0WD revision 1.1; no flash/readback write | Board/panel confirmation and device config |
| M6-01 | Campus pilot and delivery | School authorization, source data, installation and ops owner | BLOCKED | Runbook exists; no pilot config or installation | School decisions in `docs/MAC_MVP_BLOCKERS.md` |

## Working rules

- Keep PR #13 in Draft; never merge it or deploy Production from this task.
- Commit and push each validated logical milestone to `codex/mac-mvp-v1`.
- Test with synthetic data unless explicit school authorization is recorded.
- Keep local, remote staging, hardware, pilot and Production evidence separate.
