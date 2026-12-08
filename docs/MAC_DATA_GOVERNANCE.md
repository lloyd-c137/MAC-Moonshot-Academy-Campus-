# MAC Data Governance Audit

Audit date: 2026-12-08 (Asia/Singapore)
GitHub repository visibility: public (`isPrivate=false`)
Audit scope: current tracked tree, Git objects reachable from local refs, Vite public/build inputs, TAB firmware configuration boundaries.

## Classification and present exposure

| Location | Data category | Finding | Current access / propagation |
|---|---|---|---|
| `data/tab/source/2026-27-block-schedule-source.csv` | School course offerings, room/location and time-block metadata | 47×34 user-provided schedule export; repository source note says no individual student/teacher roster fields, but also explicitly says school schedule information must remain private. | Tracked in a public GitHub repository and therefore readable via GitHub web/raw/Git clone. Historical commits, clones, forks, caches and mirrors may preserve it. |
| `data/tab/reconstructed/2026-fall-week12/week12-schedule.{csv,json}` and `shared-block-timetable.json` | Historical room, course and schedule data; includes inferred/observed records | 610 reconstructed display records; archive labels it historical/private and explicitly not approved as current production truth. No current source/build import was found. | Same public Git exposure. Not under `public/`; not included by a Vite static import found in the application. Existing retired Week 12 route is separately tested as retired. |
| `data/tab/pilots/M108/` | Historical room schedule / observed events | Pilot fixtures and README are source history, not current operational data. | Public Git exposure; no build import found. |
| `firmware/tab/include/tab/device_config.example.h`, `.dev.vars.example`, `.env.example` | Configuration templates | Empty/placeholders only. Local device config, `.env*`, `.dev.vars*`, `node_modules`, build output and private readback names are Git-ignored. | Templates public; real values are not present in current tracked examples. |
| TAB private `app0` readback | Compiled device image / possible embedded provisioning data | Deliberately absent from tracked tree per migration archive. | Not present in local tracked paths or reachable Git object scan by private-dump path rule. |

The room schedule data is not a student roster, but it reveals where/when classes and campus activities are planned. It is still operationally sensitive. Past requests to show room schedules publicly do not establish the school's authorization to disclose the complete source exports.

## Secret and sensitive-file checks

- `npm run audit:public-data`: checks tracked source for high-confidence private key blocks, common GitHub/Cloudflare/AWS credentials, bearer tokens and private firmware-dump filenames. Current stabilization run: PASS, 620 tracked files, zero matches.
- Reachable object scan: 1,705 Git objects, zero matches for those high-confidence secret patterns.
- `data/tab` is outside `public/`; source/build inspection found no import into the static client bundle. Static separation does **not** make files private on a public GitHub repository.
- These checks do not detect every secret format, encoded credential, personal datum, or credential that has already been rotated. GitHub Secret Scanning / Push Protection status was not available in the current CLI/API context.

## Required classification rules

1. **Public:** approved site content and deliberately public space descriptions only.
2. **Internal operational:** timetable exports, room/course allocations, private operational details and event drafts. Store in an access-controlled server-side store; never put under `public/`, a browser import, a public demo fixture, or an anonymous device API.
3. **Personal:** student/staff names, IDs, contact data, enrollment/rosters and booking purpose. Do not ingest unless a specific school-approved purpose, minimum fields, retention period and access policy are recorded. Do not expose on a public display.
4. **Secrets:** OAuth/client secrets, device bearer tokens, Wi-Fi credentials, signing private keys and provisioned firmware. Store in Cloudflare Secrets / an approved secret manager or private device storage; never commit or include in builds/logs.
5. **Geometry:** source plan/P-ID and candidate reconstruction data remain provenance-bearing; this audit does not change the existing geometry review/verification status.

## Import and release controls

- Treat source schedule CSV/JSON as immutable input; create a separate normalized server-side import and retain source hash, date coverage and inference flags.
- Reject student/person columns unless explicitly approved and removed at source; do not expand SEIUE events to owner/initiator data. Keep `SEIUE_TYPE_MAP_JSON` explicit and use the smallest read scope.
- Only load a current timetable after the school approves its scope and an authorized owner confirms dates, rooms and the deployment audience. Historical Week 12 remains historical.
- Use Staging synthetic fixtures first. Private R2 `mac-mvp-staging` is the Staging asset boundary; Staging D1 and its application binding remain unconfigured until an isolated database exists. Production `general` must never be reused for Staging.
- Keep secrets out of Vite `VITE_*`, static assets, QR codes, firmware examples and logs. Rotate any confirmed credential leak immediately and treat already-published values as compromised.
- Run `npm run audit:public-data` in CI and review all changes to `data/`, `public/`, firmware config or schedule import paths.
- The release preflight also rejects PR changes under `data/tab/source/`, `data/tab/reconstructed/`, `data/tab/pilots/`, or the local device provisioning file. Authorized schedule imports must go through a separately approved private server-side path; this guard does not remediate files already present in public Git history.

## Owner-controlled remediation

No repository visibility change, data-file deletion, public history rewrite, or re-publication was authorized in this task. The public repo currently exposes files its own source notes classify as private. The owner must choose one of these approaches before additional public sharing:

- authorize the complete repository and its current history to remain public (and reconcile/update the data classification after school approval); or
- authorize making the repository private and, if needed, a separately reviewed history cleanup, with backup and collaborator coordination.

Until then, do not import these exports into Staging/Production or copy them into public Pages assets. The repo's existing current and historical accessibility cannot be undone by deleting only a local file.
