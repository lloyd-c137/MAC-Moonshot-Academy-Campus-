# MAC MVP M3 — Shared Calendar Events

Date: 2026-12-08  
State: `IN_PROGRESS / PARTIAL`

## Implemented

- `GET /api/events` reads active upcoming events from `events` joined to the shared `calendar_entries`; visibility is filtered by public/campus/private scope and authenticated role.
- `POST /api/events` is admin-only, requires exact same-origin requests and an idempotency key, validates input, writes the event + calendar occupancy + audit record through one D1 batch, and returns calendar conflict as HTTP 409.
- `PATCH /api/admin/events/:id` supports admin cancellation through the same calendar row and audit log, in one atomic batch.
- Migration `0004_calendar_conflicts.sql` rejects overlapping user-created events/bookings. Authoritative course/closure writes remain importable and atomically transition overlapping event/booking calendar entries to `conflict`, with an audit record, rather than allowing a booking to block a source schedule update.
- Added an Events section to the existing `/admin` shell. It creates events through the existing admin-only, same-origin, idempotent `POST /api/events`, lists visible upcoming events from `GET /api/events`, and cancels through the existing admin-only `PATCH /api/admin/events/:id`. The form uses the campus `Asia/Shanghai` timezone explicitly and displays API/auth/conflict errors instead of treating the Vite SPA fallback as success. It does not create a mock admin session or a separate event store.

## Validation

- `npm run test:events-api` — PASS against mocked auth/D1 handler contract, including anonymous write denial and CSRF-origin denial.
- `npm run validate:calendar-conflicts` — PASS against SQLite-applied repository migrations; verifies overlapping booking rejection and non-overlapping insertion.
- `npm run validate:m0`, `npm run test:tab-schedule`, `npm run test:device-api`, `npm run lint`, and `npm run build` — PASS on the same branch.
- Browser checked the Events admin section at 1440×1180; exercised space selection, campus datetime entry, and submit. The outgoing M104 interval normalized to `2026-12-09T01:00:00Z`–`02:00:00Z` for 09:00–10:00 China time. The pure Vite API fallback returned 404 and the UI showed an unavailable message; no event was created. Screenshot: [`mac-m3-events-admin-panel.png`](../output/playwright/mac-m3-events-admin-panel.png).

## Remaining

- No Cloudflare D1 is configured, so event persistence has not been exercised against remote D1.
- No identity issuer is configured; the API fails closed unless an existing verified admin session is present.
- The browser flow has not been verified against Pages Functions, remote D1, or an authenticated admin session. Event-to-frame projection is supported through the shared calendar producer but has not been verified in a deployed runtime.
- The production calendar freshness and event conflict policy need the school’s configured space rules before any room is made bookable.
