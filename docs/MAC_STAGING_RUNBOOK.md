# MAC Cloudflare Release and Staging Runbook

Status: PRODUCTION RELEASE PUBLISHED / STAGING PARKED WITHOUT A D1
Production Pages project: `mac-github` (`mac.moonshotacademy.space`, `mac.lloydev.site`). Staging remains a separate project and must never share Production D1.

## Resource inventory and blocker

- Production publish was explicitly requested. `mac-github` now serves the MAC MVP release at the existing custom domain; latest deployment is `https://0135685c.mac-github.pages.dev` (source commit `85a1e86`).
- Production binds D1 `general` (APAC), with all 12 migrations applied and 165 stable source space identities. No course timetable, event, booking, user, or device credentials were imported.
- Production binds private R2 bucket `mac-production` for `FRAMES` and `FIRMWARE`. Object inventory was not available through the Wrangler R2 CLI in this audit; no verified font object or OTA release key is configured, so device frame generation and firmware publishing remain unavailable.
- The isolated Pages project `mac-mvp-staging` remains at `https://mac-mvp-staging.pages.dev`, but its D1 binding was removed before publishing Production to prevent shared writes. It is parked and does not pass the database-backed smoke test.
- Current account inventory lists 10 D1 databases and no separate MAC Staging D1, matching Cloudflare's Free-plan quota of 10. The account plan could not be confirmed because billing-read scope is unavailable. Do not delete/reuse unrelated databases; options are owner-approved plan/quota expansion, a quota request, or an owner-verified unused MAC-owned Staging database. [Cloudflare's D1 limits](https://developers.cloudflare.com/d1/platform/limits/).

## Prepared files

- `wrangler.staging.toml.example`: Staging-only `mac-mvp-staging` D1 placeholder and private Staging R2; it rejects reuse of Production `general`.
- `wrangler.schedule-cron.toml.example`: Cron Worker on a separate Staging D1 with a five-minute trigger; never points at Production.
- `scripts/deploy_staging.sh`: fails closed unless a dedicated `mac-mvp-staging` D1 exists. It will not deploy Staging against Production `general`.
- `scripts/staging_smoke.ts`: read-only HTTPS smoke for the page, auth introspection, unauthenticated Admin API and unauthenticated device API. It does not create users, bookings, events, objects, or secrets.
- `npm run audit:public-data`: tracked-source credential/private-firmware check.

## Production verification

1. Production Pages uses `mac-github`; no DNS/custom-domain reassignment was performed.
2. D1 `general` has the existing 12 migrations and 165 space identities; the production Pages runtime returns the expected `200` auth state and `401` unauthenticated Admin/Device responses, proving its database binding is active.
3. `https://mac.moonshotacademy.space` returns HTTP 200. The read-only app smoke passed; public room snapshot for M104 is `404` because the seeded space catalog defaults to non-public. No current timetable was imported.
4. The Production `/api/auth/me` response reports `stagingLoginEnabled=false`, and staging login is guarded by exact `MAC_ENV=staging` in code and regression tests. No Production identity issuer exists yet, so Admin, bookings, schedule writes and device administration remain closed.
5. D1 binding and private R2 bindings are persisted in the `mac-github` Pages project settings.

## Re-enable isolated Staging

1. Obtain a separate `mac-mvp-staging` D1 after the account quota is increased or a dedicated MAC-owned resource is explicitly approved. Never bind Staging to `general`.
2. Set its UUID only in ignored local `wrangler.staging.toml`, run `npm run validate:staging-config`, then `MAC_DEPLOY_TARGET=staging npm run deploy:staging`.
3. Configure synthetic Staging auth secrets only through the secret manager, then run the read-only smoke and authenticated tests. Do not import private school schedules.
4. Deploy the Staging Cron only after its dedicated D1 and authorized fixtures are ready.

## Rollback

- Revert the `mac-github` production Pages deployment in Cloudflare if needed; preserve the existing custom domains. No code was merged to `main`.
- The additive D1 migrations are applied and there is no imported operational data. Do not delete `general`; before any schema/data rollback, export/backup and restore to a separate approved database.
- Staging project rollback does not change production. Keep the Staging R2 private.
- Delete/rotate only Staging credentials after the owner approves; never reuse test credentials in Production.

## Smoke results

Production smoke: **PASS (read-only only)** — `https://mac.moonshotacademy.space` returns HTTP 200; auth introspection returns unauthenticated; Admin and Device APIs fail closed with `401` (the missing D1 case is `503`); M104 snapshot returns the expected privacy-filtered `404`. D1 migrations and runtime binding are present. Authenticated workflows, schedule import, public visibility policy, R2 objects, Cron, device runtime and OTA are not tested. Production publish is complete; MVP production readiness is still PARTIAL.
