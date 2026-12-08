# MAC MVP M1 — Schedule Path Status

Date: 2026-12-08  
State: `IN_PROGRESS / PARTIAL`

## Implemented locally

- Added authenticated `POST /api/admin/schedules/fixed` for one-space Fixed JSON imports. It validates a bounded (maximum 31-day) materialization window, expands recurrence/parity/exception rules through the existing `fixedScheduleForDay` pipeline, previews overlaps against the shared calendar, and requires the exact preview revision before commit. It writes the source, rules, exceptions, materialized shared-calendar rows, obsolete-row supersession, and audit record in one D1 batch. A source-provider switch is rejected pending an explicit source-switch workflow.
- The import uses deterministic semantic schedule revisions (sync timestamps do not change schedule revision), China-local-to-UTC conversion, stable source-scoped IDs, idempotent calendar upserts, and the existing database triggers to flag authoritative course/booking conflicts. It can project `move` exceptions into the destination space without claiming that this destination is part of the source room's schedule coverage.
- Added migration `0008_fixed_schedule_anchor.sql` so D1 preserves the imported rule validity range, ISO Monday teaching-week anchor, and odd/even anchor parity. These fields are required for a later refresh worker to re-expand persisted rules without guessing the week parity.
- Added `npm run test:fixed-schedule-import`; it executes the exact batched SQL against SQLite using the current D1 migrations, including replay and the authoritative booking-conflict trigger.
- Added a Fixed JSON preview/confirm section to the existing `/admin` page. It loads a single-space document, bounds the materialization window, shows overlaps and affected spaces, and only enables commit after an API preview has returned the revision token. It does not create a local/mock admin session. Browser evidence: [`mac-m1-fixed-schedule-import-vite-limitation.png`](../output/playwright/mac-m1-fixed-schedule-import-vite-limitation.png).
- `src/features/tab/calendar.ts` expands one normalized fixed recurring-rule contract into a `DailySchedule`, including an explicit teaching-week anchor, every/odd/even patterns, effective dates, and cancel/move/replace/add exceptions.
- A normalized SEIUE response adapter maps to the same `DailySchedule` shape. It is a contract adapter only; no official endpoint, OAuth, or live request is claimed.
- Both sources use the existing `displayViewModel` for current/next emphasis. Overlapping active courses now produce a visible `conflict` state and suppress arbitrary current/next selection.
- Added `GET /api/spaces/:id/snapshot`, a server-side current-day projection from the shared `calendar_entries` and `schedule_sources`. It uses the existing `DailySchedule`/`displayViewModel` contract intended for browser and device consumers, plus privacy-filtered current/next activity and a fail-closed availability state. Missing coverage or sync history returns `unknown` rather than assuming an empty room.
- The room detail now consumes the shared current-day Space Snapshot endpoint for course state, current/next emphasis, activities, availability, and last successful sync. It refreshes without reimplementing course selection. If the public-space policy or D1 service is unavailable, it shows unknown/unavailable rather than inventing an empty schedule.
- Retired `/api/tab/week12` with HTTP 410. Its reconstruction files remain in the repository as historical evidence, but the active product path no longer labels them as current or valid schedules.
- Added `npm run test:space-calendar` for source-normalized display parity, half-open time boundaries, weekly parity, exceptions, freshness/coverage, and overlapping schedule reporting.

## Data and production boundary

`data/tab/source/2026-27-block-schedule-source.csv` is a course offering catalog, not a complete date/weekday/period assignment. The Week 12 reconstruction covers only 2026-11-02 through 2026-11-06, contains inferred slots, and its own source documentation says it is historical and not approved as a live production/device source. It is not imported into D1 or republished by this milestone. No real SEIUE credential exists in fnox configuration, and no real SEIUE API call was made.

There is not yet a D1 binding or configured remote database. The V1 JSON importer is connected to the existing Admin page, but the admin session issuer and Pages local runtime are not configured in this checkout. CSV/XLSX parsing, week editor, rolling-window refresh, scheduled coverage extension, real current timetable import, and remote D1 integration remain incomplete. The pure Vite browser check can exercise file loading but cannot execute Pages Functions; its preview request returns the explicit Pages-runtime limitation and writes nothing.

## Checks

Validation (2026-12-08): `npm run test:fixed-schedule-import`, `npm run test:space-calendar`, and `npm run test:space-snapshot` PASS; the import test executes the same D1 batch statements against SQLite with migrations and asserts re-import idempotence plus booking conflict handling. `npm run validate:m0`, `npm run lint`, and `npm run build` PASS. Build retains the pre-existing Vite `__dirname` and >500 kB bundle warnings. Browser verified `/admin`, Fixed JSON upload and disabled-until-preview flow; preview correctly explained that Vite does not host Pages Functions and confirmed no write. The route was auth-tested and its SQL batch was SQLite-integrated; no Pages runtime, remote D1, live admin session, production, or real-device test was run.
