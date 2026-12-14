# MAC MVP V1.0 — Engineering Closure Audit

Updated: 2026-12-08 (Asia/Singapore)
Branch: `codex/mac-mvp-v1`
Audit baseline: `a42e47235cc530d36ae4450c55dd204215e3402c`

This closes the locally auditable portion of AUD-02 and records partial remote Staging evidence. It does not assert full authenticated Staging, school identity, live SEIUE, physical TAB, pilot, or Production acceptance.

## Severity disposition

- **P0: none found in the locally auditable implementation paths exercised.** This is not an external penetration test or proof of absence of all vulnerabilities.
- **P1:** timetable exports classified internal/private are accessible in the public repository/history; dedicated remote Staging D1 capacity is unavailable; Production identity, live SEIUE authorization, and school-approved booking policy are absent; physical device behavior and OTA rollback are unverified. These are recorded as release blockers, not hidden by local tests.
- **P2:** existing frontend build warnings (`vite.config.ts` native `__dirname`, 617 kB campus-render chunk); current Vite bundling also reports a >500 kB chunk advisory. They do not fail build or this local feature set but merit follow-up for maintenance/load performance.
- **P3:** routine maintainability/performance refinements outside the release blockers.

## Architecture

- The runtime continues to use one D1-backed `schedule_sources` row per space, the shared `calendar_entries` projection, and the existing Fixed schedule materializer. The new SEIUE client writes to that same calendar and does not introduce another schedule store or device backend.
- `migrations/0012_seiue_sync_state.sql` adds per-source error state and an expiring sync lease. V6/V7/V8 spatial source records and review history are untouched.
- Per-space source switching is an explicit Admin operation. A switch marks the old source's active calendar entries as superseded, removes stale Fixed definitions, resets coverage/freshness, retains one stable source row, and writes an audit event. Mapping changes require a second explicit confirmation.
- `/admin` reuses the existing schedule, booking, device, event and OTA modules. Added source selection/status/manual sync and booking-policy/operations views; no duplicate application calendar was created.

## Security — local source audit

- Staging login remains fail-closed unless `MAC_ENV` is exactly `staging`. Test roles are selected by distinct server secrets, not by the request body; stable local subjects are `staging-admin`, `staging-member`, and `staging-member-2`.
- Admin, booking, device, event and source-management API routes perform server-side authorization. Cookie mutations require same-origin `Origin`; session cookies are `Secure`, `HttpOnly`, `SameSite=Lax`; random 256-bit opaque session tokens are stored only as SHA-256 hashes and expire after eight hours. Logout revokes the server-side row.
- Login request bytes are bounded to 1 KiB. The Cloudflare Pages path uses `CF-Connecting-IP` only as an edge-provided rate-limit bucket input; IP values are hashed before persistence. The 10-attempt / 15-minute limit is a server-side D1 constraint, not a UI counter.
- A second independent member identity is available for cross-user booking isolation tests. The test identity remains a bearer-cookie session: theft of a live cookie is replayable until expiry or revocation. The Staging test login is not a Production identity system and must not be exposed as a Production login path.
- Booking Admin policy writes validate time intervals and slot/duration bounds. `bookable=1` is rejected unless the server's `BOOKING_POLICY_APPROVED_SPACE_IDS` explicitly includes that space. All seeded spaces remain `bookable=0`.
- SEIUE uses a fixed official HTTPS origin, bounded request/response sizes, timeouts, response validation, explicit upstream event-type mapping, and no client-side credential path. Upstream owner/initiator fields are not copied into MAC. Unknown event types fail closed. Error/audit logs contain safe codes, not access tokens or secrets.
- Local regex scan across 1,705 Git objects reachable from current local refs found zero high-confidence private-key, GitHub token, Cloudflare token, AWS key, bearer-token, or Wi-Fi credential patterns. This is a bounded pattern scan, not a guarantee against every credential format. `gitleaks` and `trufflehog` are not installed in the current environment.
- Residual boundary: the GitHub repository is public and contains school schedule files that repository documentation labels private/internal. See `MAC_DATA_GOVERNANCE.md` and blocker `DATA-GOV-01`. No visibility change, history rewrite, file removal, or data re-publication was performed.

## Data integrity

- Local migration validation applies migrations `0001` through `0012` to a fresh SQLite database. Booking, event, schedule and source writes remain on the existing shared calendar and conflict triggers.
- SEIUE sync uses per-space D1 leases and a fenced atomic batch. It fetches a Shanghai-local window from yesterday through 30 days ahead; only a complete, validated response supersedes source-owned entries. Failures leave prior calendar rows intact and mark the source `stale` or `unavailable` with a safe error code. Stable IDs derive from a canonical content digest and duplicate ordinal because the verified event sample has no stable event ID.
- A source-type mapping is required in server config (`SEIUE_TYPE_MAP_JSON`). The official sample provides a `type` field but no enum; values are not guessed. Unknown types reject the whole sync, preserving the prior cache.
- Booking cancellation remains owner/admin checked; administrator listing is authenticated and bounded to 200 rows. No private schedule file was imported into D1.

## Firmware / hardware

- Repository docs and driver identify the candidate hardware as ESP32-D0WD, GDEM075F53 800×480 four-color panel, JD79665CA and SPI pins BUSY 13 / RST 12 / DC 14 / CS 27 / SCK 18 / MOSI 23. The archived layout and current CSV retain two 0x140000 OTA slots at `0x10000` and `0x150000`.
- Current local device configuration is absent. A prior read-only chip query reported ESP32-D0WD revision 1.1 and 4 MB flash. That does not verify the attached panel, live wiring, running application, provisioning or recovery behavior. No flash, erase, eFuse, or physical panel operation was performed in this closure.
- Online firmware compile and source-level OTA tests remain software evidence only. Signed image verification and dual-slot application fallback exist, but physical boot selection, rollback, interrupted power, current consumption and display refresh remain `NOT_TESTED`.

## Independent status

| Area | State | Evidence boundary |
|---|---|---|
| Architecture audit | PASS (local source audit) | Shared Calendar/API paths reused; no second authoritative schedule store. |
| Security audit | PASS for local P0/P1 controls; Production identity BLOCKED | Local regression only; bearer-session replay residual documented. |
| Data integrity audit | PASS for local schema/contracts; school-data distribution BLOCKED | Migrations and source data boundaries reviewed; no current timetable imported. |
| Firmware audit | PARTIAL | Source, build, archive, partition layout reviewed; physical runtime/OTA not verified. |
| Production Cloudflare release | PARTIAL | Release `85a1e86` is live at `mac.moonshotacademy.space`; D1 `general` and private R2 are bound; read-only smoke passes. Admin writes, current schedule, device, Cron and OTA acceptance remain open. |
| Isolated Cloudflare Staging | BLOCKED | Staging is parked without D1 because `general` is reserved for Production and no second D1 can currently be created at account quota. |
| Live SEIUE | BLOCKED on school grant | Code and contract fixtures implemented; no live credentials/request. |
| Production / campus pilot | NOT_TESTED / BLOCKED | No production authorization or school approvals. |

## Production stabilization addendum (2026-12-08)

- Latest remote `main` is `d033e7ddc4e96e11b891e9a89b386336946220a3`; Draft PR #13 is `68d7b987e435332d28c9f499750147d959a380a4`; active Pages Production remains deployment `0135685c-a396-4283-915f-8152e1ad6ff6` from `85a1e86213c643aa9f8d6851f275b08a29481d9a`. The PR SHA is not live in Production.
- Read-only remote D1 verification confirmed 12 migrations and 165 spaces; current calendar/events/bookings/devices counts are zero. Home returned 200, session introspection returned unauthenticated with Staging login disabled, and Admin returned 401.
- Added a candidate release gate and protected `main` with a required PR, one approval, strict `validate`, resolved conversations, and no admin bypass/force push/deletion. No Production resources/configuration changed and no PR merge or deployment occurred.
- Local Fixed/SEIUE contract and Admin tests passed; no approved current timetable or live SEIUE credentials/API call exist. Firmware preflight compiled the online target with no serial port or hardware write; R2 font object and physical device remain unverified.
- Cloudflare account lists ten D1 databases. The Cloudflare Free-plan documentation currently sets a 10-database account limit; exact account billing plan could not be read. Separate Staging D1 is therefore still blocked.
