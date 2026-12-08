# MAC Cloudflare Staging Runbook

Status: PREPARATION COMPLETE / REMOTE D1 BLOCKED
Production: untouched. Runbook commands target a new, isolated `mac-mvp-staging` Pages project and D1 only.

## Resource inventory and blocker

- Wrangler is authenticated to the MAC Cloudflare account. Current read-only D1 inventory returns exactly 10 databases; none is MAC-owned. Existing names belong to other applications and are not candidates for reuse/deletion.
- A read-only `wrangler d1 create mac-mvp-staging` attempt returned the account error **“maximum number of D1 databases for your account”**. No D1 was created, removed or repurposed.
- [Cloudflare's D1 limits](https://developers.cloudflare.com/d1/platform/limits/) document a Free tier maximum of 10 databases; a paid Workers account has a higher database quota. The account plan could not be read conclusively because the current Wrangler OAuth token lacks the billing scope. Inventory count + rejection are consistent with the Free 10-database limit; the exact billing plan remains unverified.
- Existing private R2 bucket `mac-mvp-staging` is present. It is not currently bound to a deployed MAC application. It can hold private `FRAMES` and `FIRMWARE` objects under separate prefixes/bindings.
- No Pages staging project, D1 binding, remote migrations, application secrets, Cron deployment or remote smoke test was created in this task. Production Pages configuration was not changed.

## Prepared files

- `wrangler.staging.toml.example`: separate Pages project name, `MAC_ENV=staging`, placeholder dedicated D1 ID, private R2 bindings, safe non-secret variables. No secret values.
- `wrangler.schedule-cron.toml.example`: Cron Worker on a separately named staging D1 with the five-minute trigger; no Production D1 ID.
- `scripts/deploy_staging.sh`: fails closed unless explicitly targeted as Staging, config uses only `mac-mvp-staging`, no placeholder ID remains, private R2 exists, and the dedicated staging D1 is discoverable. It applies migrations, builds, then deploys only the isolated staging Pages project.
- `scripts/staging_smoke.ts`: read-only HTTPS smoke for the page, auth introspection, unauthenticated Admin API and unauthenticated device API. It does not create users, bookings, events, objects, or secrets.
- `npm run audit:public-data`: tracked-source credential/private-firmware check.

## After the owner provides isolated D1 capacity

1. Create a dedicated D1 named `mac-mvp-staging`; do not bind an unrelated application database. Save its ID in a local ignored `wrangler.staging.toml` copied from the example.
2. Verify the `mac-mvp-staging` private bucket and create/authorize only the required staging font object. Keep the bucket private; no public bucket URL.
3. Configure the Pages Staging secrets interactively with `npx wrangler pages secret put NAME --project-name mac-mvp-staging`. Minimum Staging auth secrets: `STAGING_ADMIN_LOGIN_SECRET`, `STAGING_MEMBER_LOGIN_SECRET`, `STAGING_MEMBER2_LOGIN_SECRET` (three distinct random values, each >=32 chars). Never put them in the TOML or command-line arguments.
4. Configure corresponding secrets on the Cron Worker (`npx wrangler secret put NAME --config wrangler.schedule-cron.toml`) only when authorized SEIUE credentials exist. `SEIUE_CLIENT_ID`, `SEIUE_CLIENT_SECRET`, `SEIUE_SCHOOL_ID`, `SEIUE_PERMISSION_SCOPE`, and confirmed `SEIUE_TYPE_MAP_JSON` remain absent until granted. Missing or unknown type mapping intentionally leaves SEIUE sync unavailable/stale.
5. Configure the approved OTA public key/key ID for Staging; the private signing key belongs in a protected secret provider, never the repository.
6. Run `MAC_DEPLOY_TARGET=staging npm run deploy:staging`. This is not a Production deployment path.
7. Review the remote migration list, then run `MAC_STAGING_URL=https://<isolated-preview-host> npm run test:staging-smoke`.
8. Use dedicated synthetic Admin/member test accounts to verify import/read/policy/event/booking/remote D1 conflict behavior and private frame/R2 auth. Do not import the public-repository school schedule files.
9. Deploy the Cron Worker from its staging-only config and verify fixed refresh plus SEIUE stale behavior in Worker logs; logs should contain safe result counts/codes only.

## Rollback

- Stop/rollback only the `mac-mvp-staging` Pages deployment and `mac-schedule-cron-staging` Worker. Keep its D1 for inspection until an authorized owner approves deletion; preserve export/backup before any destructive cleanup.
- Revert a staging Pages deployment to its previous deployment in Cloudflare; do not change the Production Pages alias or custom domain.
- D1 schema downgrades are not automated. Rollback means stop new writes, restore an authorized Time Travel/backup point to a new isolated staging DB, then repoint Staging after review.
- Delete/rotate only Staging credentials after the owner approves; never reuse test credentials in Production.

## Smoke results

Remote smoke: **NOT_RUN** — there is no dedicated remote Staging D1 or bound Pages runtime. Local API/module tests do not count as Cloudflare Staging acceptance.
