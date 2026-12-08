# MAC MVP M3 — Shared Calendar Events

Date: 2026-12-08  
State: `IN_PROGRESS / PARTIAL`

## Implemented

- `GET /api/events` reads active upcoming events from `events` joined to the shared `calendar_entries`; visibility is filtered by public/campus/private scope and authenticated role.
- `POST /api/events` is admin-only, requires exact same-origin requests and an idempotency key, validates input, writes the event + calendar occupancy + audit record through one D1 batch, and returns calendar conflict as HTTP 409.
- `PATCH /api/admin/events/:id` supports admin cancellation through the same calendar row and audit log, in one atomic batch.
- Migration `0004_calendar_conflicts.sql` rejects overlapping user-created events/bookings. Authoritative course/closure writes remain importable and atomically transition overlapping event/booking calendar entries to `conflict`, with an audit record, rather than allowing a booking to block a source schedule update.

## Validation

- `npm run test:events-api` — PASS against mocked auth/D1 handler contract, including anonymous write denial and CSRF-origin denial.
- `npm run validate:calendar-conflicts` — PASS against SQLite-applied repository migrations; verifies overlapping booking rejection and non-overlapping insertion.
- `npm run validate:m0`, `npm run test:tab-schedule`, `npm run test:device-api`, `npm run lint`, and `npm run build` — PASS on the same branch.

## Remaining

- No Cloudflare D1 is configured, so event persistence has not been exercised against remote D1.
- No identity issuer is configured; the API fails closed unless an existing verified admin session is present.
- No admin UI or event-to-frame producer exists yet, so events do not yet appear on the TAB.
- The production calendar freshness and event conflict policy need the school’s configured space rules before any room is made bookable.
