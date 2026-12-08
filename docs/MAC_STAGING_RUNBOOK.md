# MAC Cloudflare Staging Runbook

Status: ISOLATED STAGING DEPLOYED / READ-ONLY SMOKE PASSED
Production: untouched. Runbook commands target a new, isolated `mac-mvp-staging` Pages project and D1 only.

## Resource inventory and blocker

- Wrangler is authenticated to the MAC Cloudflare account. After the owner explicitly authorized a D1 named `general`, `wrangler d1 create general` succeeded in APAC. All 12 checked-in application migrations are now applied, including the seed of 165 stable source space identities. It is reserved by this deployment for MAC Staging and will not be attached to Production.
- The earlier `mac-mvp-staging` D1 creation attempt had been rejected at the account limit. The current D1 inventory now includes the newly created `general`; the account's exact billing plan remains unverified because the Wrangler OAuth token lacks billing-read scope. [Cloudflare's D1 limits](https://developers.cloudflare.com/d1/platform/limits/) document Free at 10 databases and Workers Paid at a higher quota.
- Existing private R2 bucket `mac-mvp-staging` is present. It is intended for private `FRAMES` and `FIRMWARE` objects under separate bindings.
- The existing production Pages project is `mac-github` and owns the live MAC domains. A separate `mac-mvp-staging` Pages project was created with branch `staging` as its production branch; the project is isolated and does not own the live MAC domains. Do not modify `mac-github` or its domains.
- Staging is available at `https://mac-mvp-staging.pages.dev`; latest immutable deployment is `https://6aa1ae58.mac-mvp-staging.pages.dev` (deployment `6aa1ae58-c784-484c-804d-fab7c07426b4`, source commit `b86d68c`). The explicitly authorized deployment applied all 12 migrations to `general`; remote D1 has 165 seeded source space identities and no schedule imports.

## Prepared files

- `wrangler.staging.toml.example`: separate Pages project name, `MAC_ENV=staging`, placeholder `general` D1 ID, private R2 bindings, safe non-secret variables. No secret values.
- `wrangler.schedule-cron.toml.example`: Cron Worker on the Staging `general` D1 with the five-minute trigger; no Production D1 ID.
- `scripts/deploy_staging.sh`: fails closed unless explicitly targeted as Staging, config uses only the `mac-mvp-staging` Pages project, no placeholder ID remains, private R2 exists, and the `general` D1 is discoverable. It applies migrations, builds, temporarily stages the ignored root `wrangler.toml` required by Pages, then deploys only the isolated Staging Pages project.
- `scripts/staging_smoke.ts`: read-only HTTPS smoke for the page, auth introspection, unauthenticated Admin API and unauthenticated device API. It does not create users, bookings, events, objects, or secrets.
- `npm run audit:public-data`: tracked-source credential/private-firmware check.

## Staging deployment steps

1. The owner-authorized `general` D1 is already created for this MAC Staging deployment. Copy the example to the ignored local `wrangler.staging.toml` and insert the verified `general` D1 ID; never commit that environment file. The deploy script stages a temporary ignored root `wrangler.toml` because Pages does not accept a custom config path.
2. Verify the `mac-mvp-staging` private bucket and create/authorize only the required staging font object. Keep the bucket private; no public bucket URL.
3. Configure the Pages Staging secrets interactively with `npx wrangler pages secret put NAME --project-name mac-mvp-staging`. Minimum Staging auth secrets: `STAGING_ADMIN_LOGIN_SECRET`, `STAGING_MEMBER_LOGIN_SECRET`, `STAGING_MEMBER2_LOGIN_SECRET` (three distinct random values, each >=32 chars). Never put them in the TOML or command-line arguments.
4. Configure corresponding secrets on the Cron Worker (`npx wrangler secret put NAME --config wrangler.schedule-cron.toml`) only when authorized SEIUE credentials exist. `SEIUE_CLIENT_ID`, `SEIUE_CLIENT_SECRET`, `SEIUE_SCHOOL_ID`, `SEIUE_PERMISSION_SCOPE`, and confirmed `SEIUE_TYPE_MAP_JSON` remain absent until granted. Missing or unknown type mapping intentionally leaves SEIUE sync unavailable/stale.
5. Configure the approved OTA public key/key ID for Staging; the private signing key belongs in a protected secret provider, never the repository.
6. The isolated `mac-mvp-staging` Pages project has been created with production branch `staging`. Never target the existing production `mac-github` project or its custom domains.
7. The first isolated deployment was made with `MAC_DEPLOY_TARGET=staging npm run deploy:staging`; do not point this command at Production.
8. Smoke test: `MAC_STAGING_URL=https://mac-mvp-staging.pages.dev npm run test:staging-smoke` passed; the latest immutable deployment URL `https://6aa1ae58.mac-mvp-staging.pages.dev` also passes.
9. Use dedicated synthetic Admin/member test accounts to verify import/read/policy/event/booking/remote D1 conflict behavior and private frame/R2 auth. Do not import the public-repository school schedule files.
10. Deploy the Cron Worker from its staging-only config and verify fixed refresh plus SEIUE stale behavior in Worker logs; logs should contain safe result counts/codes only.

## Rollback

- Stop/rollback only the `mac-mvp-staging` Pages deployment and `mac-schedule-cron-staging` Worker. Keep its D1 for inspection until an authorized owner approves deletion; preserve export/backup before any destructive cleanup.
- Revert a staging Pages deployment to its previous deployment in Cloudflare; do not change the Production Pages alias or custom domain.
- D1 schema downgrades are not automated. Rollback means stop new writes, restore an authorized Time Travel/backup point to a new isolated staging DB, then repoint Staging after review.
- Delete/rotate only Staging credentials after the owner approves; never reuse test credentials in Production.

## Smoke results

Remote smoke: **PASS (read-only only)** — HTTPS page, auth introspection (`authenticated=false`), and fail-closed unauthenticated Admin and Device APIs passed against the project URL and latest immutable deployment. All 12 migrations are applied. The synthetic Staging login secrets are not configured, so authenticated Admin/Booking workflows, writes, R2 object access, Cron and OTA remain untested. No real timetable data was imported. Production `mac-github` is untouched.
