# MAC MVP M0 — Repository Audit

Audit date: 2026-12-08  
Branch: `codex/mac-mvp-v1`  
Audited source: remote `main` at `d033e7ddc4e96e11b891e9a89b386336946220a3`

## Existing paths and reuse decisions

| Area | Current evidence | Decision |
|---|---|---|
| Space identity | `src/data/sourceRooms.ts` exports 165 unique FF-01 space IDs; identity catalog includes 102 base room codes and 63 auxiliary/public spaces. Geometry status is explicitly candidate/unresolved in existing data. | Reuse IDs and names only. Do not treat catalog metadata or candidate geometry as permission to book or as drawing verification. |
| Map and sensors | `src/data/floorplanData.ts`, `src/services/spaceModel.ts`, `src/config/campusConfig.ts`, energy and sensor modules remain active. The browser-local config in `campusConfig.ts` is not an authoritative server store. | Preserve existing UI/runtime. No map or sensor writes are moved in M0. |
| Schedule | `src/features/tab/schedule.ts` contains `selectCoursesAtTime` and `FixedScheduleAdapter`; `functions/api/tab/week12.ts` serves a fixed historical week (2026-11-02 to 2026-11-06). | Keep the historical endpoint isolated as legacy. M1 must provide one normalized calendar path; do not use this endpoint as current schedule truth. |
| Admin | `src/admin/AdminPage.tsx` persists edits to localStorage; `vite.config.ts` provides a loopback-only development file writer. No production privileged configuration API exists in this checkout. | Preserve development behavior. New authorization helper fails closed; production writes remain unimplemented until identity and D1 bindings are configured. |
| Pages Functions | Only `functions/api/tab/week12.ts` exists. No shared D1 binding, migration runner, auth middleware, or device API is configured. | Add shared auth primitives and migrations without changing current public app behavior. |
| TAB firmware | `firmware/tab` is the repository build target. The current repo source does not prove the state of a previously flashed physical panel. | Preserve sources. No hardware write or production claim in M0. |
| Secrets and archive | `docs/tab/archive/standalone-2026-11-27/MIGRATION_STATUS.md` confirms 17/18 historical source blobs are archived; the compiled readback remains deliberately private. | Preserve the archive boundary; do not publish dumps, tokens, Wi-Fi credentials, or private schedule data. |

## M0 additions

- `migrations/0001_core.sql`: D1-compatible core schema for spaces/policies, identity/session hashes, schedule-source configuration and recurrence/exception storage, shared calendar entries, events/bookings, one-to-one device bindings, hashed device credentials, operational status, signed-release metadata, audit and idempotency records.
- `scripts/seed_mvp_spaces.ts` and generated `migrations/0002_seed_source_spaces.sql`: deterministic seed from the existing source room catalog. It sets `bookable=0` and `public_readable=0`; it imports no geometry, sensor values, capacity, schedule, or inferred booking policy.
- `functions/_shared/auth.ts`: server-side opaque session/device-token hashing and actor resolution, fail-closed without D1; device access is constrained to its current binding; visitors require an explicitly public active space; only admins can manage.
- `.dev.vars.example`: documents a local-only environment marker. No Cloudflare binding or real secret is provisioned by this change.

## Environment and authority boundaries

- **Local:** migrations can be validated against a temporary SQLite database; no user data is imported.
- **Preview / production:** Cloudflare D1 databases, Pages bindings, real identity provider, and access policy are not configured or verified in this milestone. Do not point these migrations at production until the environment-specific D1 resources and migration plan are reviewed.
- **Authentication:** there is no mock login and no public write bypass. Session issuance/OIDC or school-email verification remains unimplemented pending the school identity decision and server bindings.
- **Geometry:** existing candidate maps are not elevated to verified geometry by the space catalog seed.

## M0 evidence

`npm run validate:m0` applies both migrations to a disposable local SQLite DB, confirms all 165 space IDs have policies, confirms no spaces are public/bookable by default, checks one active device per space and one active space per device, verifies one schedule source per space and checks foreign keys. It also tests token hashing and fail-closed actor/role/scope policy.

`npm run lint` and `npm run build` are recorded in `docs/MAC_MVP_PROGRESS.md` after the milestone run.

## M0 remaining blockers

1. School-approved identity provider and verified account provisioning.
2. Separate Cloudflare D1 resources and Pages bindings for preview and production; no remote database was created or changed.
3. Cloudflare compatibility/quotas and migration execution path must be confirmed before remote rollout.
4. Space visibility, booking eligibility, capacity, and access policies require school approval; therefore all seeded policies are closed.

## Follow-up independent audit (2026-12-08)

- Session issuance is now implemented only for isolated Staging with two independently configured high-entropy secrets; Production identity remains blocked on an approved school IdP. `functions/api/auth/me.ts`, `functions/api/auth/staging-session.ts`, and `functions/api/auth/logout.ts` use the existing `user_sessions` schema and new migration `0011_staging_auth_rate_limit.sql`.
- Admin and Booking route gates now require a valid session. Admin APIs remain independently protected server-side. Staging secrets are never bundled; no test identity can be issued unless `MAC_ENV=staging`, both distinct secrets are at least 32 characters, and the D1 binding is available.
- New public-repository privacy finding: tracked timetable-related files exist under `data/tab/` in a public repository. Current source/build inspection found no application import from those datasets into `public/`; they were not loaded into Staging. Their source documentation calls them private or historical, so repository visibility/history remediation is owner-controlled and recorded in `docs/MAC_MVP_BLOCKERS.md`.
- Cloudflare account inventory found no MAC D1 or R2 before this run. The isolated private R2 `mac-mvp-staging` was created. Remote D1 creation was rejected by the account database quota, so no remote migrations, bindings, or authenticated API writes were run.
- Read-only serial probe returned `ESP32-D0WD revision v1.1`; it does not verify board wiring, e-paper model, running image, or OTA rollback. No device write occurred.
- Focused regression: `npm run test:staging-auth` PASS; local Pages Functions + local D1 with 0001–0011 and Playwright Admin login flow PASS. These are local evidence only.

## Engineering closure follow-up (2026-12-08)

- Auth review verified production fail-closed behavior for the staging issuer, distinct high-entropy role secrets, stable user IDs for two member fixtures, secure session cookies, expiry/revocation through the existing validator, request-size limits, same-origin mutations and D1-backed hashed-IP throttling. An optional third member fixture is also required to be distinct. `npm run test:staging-auth` covers the new negative cases. This is not a school identity provider.
- Data review: current tracked-file and reachable Git-object scans found no high-confidence API/cloud/device/Wi-Fi secret patterns. These bounded patterns do not prove that all sensitive data is absent. Public timetable exports remain an owner/school governance issue; no visibility or history mutation was made.
- Firmware review confirmed source/archive compatibility boundaries and re-ran a read-only partition check plus online firmware compilation. No current serial target was detected, so panel, live partitions, TLS runtime, physical OTA and rollback remain unverified. No flash/readback/eFuse operation was performed.
- See `docs/MAC_MVP_ENGINEERING_CLOSURE.md` for findings and evidence boundaries, and `docs/MAC_MVP_BLOCKERS.md` for actions only an account owner or school can take.
