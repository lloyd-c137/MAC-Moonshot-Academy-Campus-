import assert from 'node:assert/strict';
import { validateBookingRequest, type BookingPolicyRow } from '../functions/_shared/booking';

const policy: BookingPolicyRow = {
  bookable: 1,
  opening_hours_json: JSON.stringify({ wed: [{ start: '08:00', end: '17:00' }] }),
  booking_rules_json: JSON.stringify({ slot_minutes: 30, min_duration_minutes: 30, max_duration_minutes: 120, max_advance_days: 7, freshness_minutes: 1440 }),
  data_state: 'valid', coverage_start: '2026-12-08', coverage_end: '2026-12-15', last_success_at: '2026-12-08T00:00:00.000Z',
};
const now = new Date('2026-12-08T00:00:00.000Z');
const booking = { startsAt: '2026-12-09T09:00:00+08:00', endsAt: '2026-12-09T11:00:00+08:00', policy, now };
assert.equal(validateBookingRequest(booking), null);
assert.equal(validateBookingRequest({ ...booking, startsAt: '2026-12-09T09:15:00+08:00' }), 'INVALID_BOOKING_DURATION_OR_SLOT');
assert.equal(validateBookingRequest({ ...booking, endsAt: '2026-12-09T11:30:00+08:00' }), 'INVALID_BOOKING_DURATION_OR_SLOT');
assert.equal(validateBookingRequest({ ...booking, startsAt: '2026-12-09T18:00:00+08:00', endsAt: '2026-12-09T19:00:00+08:00' }), 'SPACE_CLOSED');
assert.equal(validateBookingRequest({ ...booking, policy: { ...policy, data_state: 'stale' } }), 'BOOKING_NOT_CONFIGURED_OR_CALENDAR_UNAVAILABLE');
assert.equal(validateBookingRequest({ ...booking, policy: { ...policy, coverage_end: '2026-12-08' } }), 'SCHEDULE_COVERAGE_INCOMPLETE');
assert.equal(validateBookingRequest({ ...booking, policy: { ...policy, last_success_at: '2026-12-06T00:00:00.000Z' } }), 'SCHEDULE_STALE');
console.log('M4 booking policy PASS: Shanghai timezone, slot/duration, opening hours, coverage, freshness, and fail-closed configuration.');
