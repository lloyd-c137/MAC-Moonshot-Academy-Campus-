# MAC MVP M1 — Schedule Path Status

Date: 2026-12-08  
State: `IN_PROGRESS / PARTIAL`

## Implemented locally

- `src/features/tab/calendar.ts` expands one normalized fixed recurring-rule contract into a `DailySchedule`, including an explicit teaching-week anchor, every/odd/even patterns, effective dates, and cancel/move/replace/add exceptions.
- A normalized SEIUE response adapter maps to the same `DailySchedule` shape. It is a contract adapter only; no official endpoint, OAuth, or live request is claimed.
- Both sources use the existing `displayViewModel` for current/next emphasis. Overlapping active courses now produce a visible `conflict` state and suppress arbitrary current/next selection.
- Added `GET /api/spaces/:id/snapshot`, a server-side current-day projection from the shared `calendar_entries` and `schedule_sources`. It uses the existing `DailySchedule`/`displayViewModel` contract intended for browser and device consumers, plus privacy-filtered current/next activity and a fail-closed availability state. Missing coverage or sync history returns `unknown` rather than assuming an empty room.
- The room detail now consumes the shared current-day Space Snapshot endpoint for course state, current/next emphasis, activities, availability, and last successful sync. It refreshes without reimplementing course selection. If the public-space policy or D1 service is unavailable, it shows unknown/unavailable rather than inventing an empty schedule.
- Retired `/api/tab/week12` with HTTP 410. Its reconstruction files remain in the repository as historical evidence, but the active product path no longer labels them as current or valid schedules.
- Added `npm run test:space-calendar` for source-normalized display parity, half-open time boundaries, weekly parity, exceptions, freshness/coverage, and overlapping schedule reporting.

## Data and production boundary

`data/tab/source/2026-27-block-schedule-source.csv` is a course offering catalog, not a complete date/weekday/period assignment. The Week 12 reconstruction covers only 2026-11-02 through 2026-11-06, contains inferred slots, and its own source documentation says it is historical and not approved as a live production/device source. It is not imported into D1 or republished by this milestone. No real SEIUE credential exists in fnox configuration, and no real SEIUE API call was made.

There is not yet a D1 binding or configured remote database. The fixed-rule schema and in-memory expander are implemented, and the shared snapshot read contract is consumed by room detail, but an authenticated/admin import flow and the production recurrence-to-calendar materializer remain incomplete.

## Checks

Validation (2026-12-08): `npm run test:space-calendar` and `npm run test:space-snapshot` PASS; `npm run validate:m0`, `npm run lint`, and `npm run build` PASS. Build retains the pre-existing Vite `__dirname` and >500 kB bundle warnings. Snapshot handlers were tested with mocked D1; no remote D1, browser, production, or real-device test was run.
