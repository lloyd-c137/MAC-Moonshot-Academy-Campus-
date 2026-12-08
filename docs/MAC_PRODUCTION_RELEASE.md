# MAC MVP — Production Release Gate

Updated: 2026-12-08 (Asia/Singapore)

This gate controls code eligibility for the existing Cloudflare Pages production project. It does not grant approval to merge, publish, import school data, enable booking, or flash TAB hardware.

## Release path

1. Develop on `codex/mac-mvp-v1` and keep PR #13 in Draft until the owner separately changes that decision.
2. GitHub Actions runs `validate` for the PR. It includes schedule, import, authorization, API, migration, data scan, web typecheck/build, online firmware compile and release-candidate checks.
3. The `Release candidate preflight` step emits the exact source commit, ordered migrations, and migration-set SHA-256. It verifies contiguous migration versions, the isolated Staging template, the exact Staging-only login guard, rejects newly changed private timetable/pilot/local provisioning paths, and ensures those assets did not enter `dist/`.
4. Before a Production release, verify the target is Cloudflare Pages `mac-github`, Production branch `main`, domain `mac.moonshotacademy.space`, D1 `general`, and private R2 `mac-production`. Staging must remain on its own project, D1 and R2; the Staging D1 is currently unavailable and the project is parked without it.
5. Record the approved PR commit and the actual Cloudflare deployment ID/SHA. A green repository preflight is not a remote resource check or deployment authorization.
6. Confirm all migrations required by the candidate are already applied or have a reviewed, backward-compatible migration plan. The CI gate rejects edits/removals to migrations present in the PR base and rejects destructive table/column drops. Do not apply migrations from this runbook. Production currently records `0001`–`0012`; the remote `general` query returned 12 applied rows.
7. Confirm the release contains no private/current schedule import, test credentials, Staging session access, user/booking records, or unapproved school data. Public repository history currently includes operational schedule exports; see `MAC_DATA_GOVERNANCE.md`. The app build is separately checked to exclude these files.

## Candidate validation

```sh
npm ci
npm run test:tab-schedule
npm run test:fixed-schedule-import
npm run test:seiue
npm run test:seiue-sync
npm run validate:seiue-sql
npm run test:admin-workflows
npm run audit:public-data
npm run validate:staging-config
npm run test:staging-auth
npm run validate:calendar-conflicts
npm run validate:m0
npm run lint
npm run build
npm run validate:release
```

`validate:release` is read-only. Its receipt identifies the Git commit and migration set but deliberately states that it is not Production approval.

## Current release evidence

- GitHub `main`: `d033e7ddc4e96e11b891e9a89b386336946220a3`.
- PR #13 Draft HEAD: `53f9108126855e9f086e74c8c3bd33d2df909ab4`; push run [48049284322](https://github.com/lloyd-c137/MAC-Moonshot-Academy-Campus-/actions/runs/48049284322) and PR run [48049293848](https://github.com/lloyd-c137/MAC-Moonshot-Academy-Campus-/actions/runs/48049293848) both passed, including Release candidate preflight and TAB firmware compilation.
- Cloudflare active Production deployment: `0135685c-a396-4283-915f-8152e1ad6ff6`, source `85a1e86213c643aa9f8d6851f275b08a29481d9a`, on branch `main`.
- Production Pages is the only MAC binding observed for D1 `general`; its tables and rows match the MAC schema. A local workspace search found no second configuration referencing its ID, but this does not prove that no external Worker uses the database. Read-only query: migrations `0001`–`0012`, 165 spaces, and 0 calendar entries, events, bookings, or devices at audit time. Production R2 is `mac-production`.
- The live custom domain and unauthenticated API smoke are available in `MAC_MVP_ACCEPTANCE.md`. No Production write, migration, R2 upload, or deployment was performed in this audit.
- The Cloudflare Pages Git integration tracks `main`; merging a validated PR will trigger Pages' configured Git deployment. This task does not change that setting.
- GitHub `main` protection was configured during this task: PR required, one approval, strict required check `validate`, conversation resolution, no admin bypass, no force push and no deletion. This makes the existing Pages Git deployment path depend on a validated reviewed PR.

## Rollback

- Current known-good Pages target before the next release is deployment `0135685c-a396-4283-915f-8152e1ad6ff6` / source `85a1e86213c643aa9f8d6851f275b08a29481d9a`.
- If a later web deployment fails, use the Cloudflare Pages dashboard to roll back `mac-github` to the last known-good immutable Production deployment and verify the custom domain and read-only smoke. Update this target in this file after every release.
- A Pages rollback changes code only. It does not reverse D1 schema or data writes. This audit made none. Before any future migration or data import, take an approved D1 backup, verify compatibility with the rollback code, and document the restore decision; prefer a forward fix for additive schema changes.
- Do not delete the failed deployment or overwrite release assets during rollback; preserve deployment and audit evidence.

## Current limitations

- The Production release source SHA is not the PR HEAD or current `main` SHA. The latest PR HEAD is a Preview candidate; the active Production deployment remains `85a1e86`. No new Production deployment was made.
- Cloudflare lists 10 account D1 databases and no MAC Staging database. That matches the current Free-plan limit of 10; billing tier could not be read. Resolution options are an owner-approved paid-plan/quota change, a Cloudflare quota request, or a verified unused MAC-owned Staging database. Do not reuse unrelated databases. See [Cloudflare D1 limits](https://developers.cloudflare.com/d1/platform/limits/).
- Release readiness remains separate from product readiness: no approved production IdP, current authorized timetable, booking policy, live SEIUE tenant, production font object, Cron activation, device credential/key, physical TAB acceptance, or campus pilot is present.
