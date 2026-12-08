# MAC MVP M4 — Booking API Foundation

Date: 2026-12-08  
State: `IN_PROGRESS / PARTIAL`

## Implemented

- `POST /api/bookings` requires a verified member/admin session, same-origin request, idempotency key, active room and explicit per-space policy. It checks opening hours, Asia/Shanghai slot boundaries, duration, future window, schedule coverage, and configured freshness before attempting a write.
- Booking, shared `calendar_entries` occupancy, and audit record are inserted in one D1 batch. SQL overlap triggers serialize concurrent space use. Booking conflicts return HTTP 409.
- `POST /api/bookings/:id/cancel` permits the owner or admin to cancel an upcoming booking and updates the same calendar row atomically; `GET /api/me/bookings` returns only the authenticated user’s records.
- Existing source course/closure writes remain authoritative. They can be imported even when overlapping an existing event/booking; affected user calendar items and booking records are marked `conflict` in the same transaction and logged.
- No room is made bookable by these changes. The seeded room policies remain closed and have no freshness/open-hours configuration, so the API denies requests until an authorized admin configures a room and the calendar has complete fresh coverage.

## Validation

- `npm run test:booking-policy` — PASS for timezone, slot/duration, hours, freshness, coverage and fail-closed policy handling.
- `npm run test:bookings-api` — PASS for authentication, CSRF, idempotent replay, conflict handling, owner-only cancellation and private booking listing using mocked handlers.
- `npm run validate:calendar-conflicts` — PASS using SQLite-applied migrations, including a two-connection simultaneous insert (one winner), source schedule conflict transition, and half-open interval behavior.
- Actual Cloudflare D1 concurrency, browser login, QR booking and device frame synchronization are not yet verified.

## Blockers / not implemented

- No school identity issuer or session creation flow is configured. These endpoints fail closed without an existing verified session.
- There is no booking UI/QR flow wired to the endpoint yet.
- No room booking rules or opening hours are authorized/configured, and no fresh dated schedule coverage is stored in D1.
- A source import path still needs to consume these SQL conflict transitions and notify affected users/admins; no notification channel is configured.
