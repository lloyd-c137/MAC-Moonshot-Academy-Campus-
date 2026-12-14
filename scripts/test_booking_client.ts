import assert from 'node:assert/strict';
import { bookingErrorMessage, shanghaiDateTimeInput, shanghaiDateTimeToIso } from '../src/features/booking/bookingFormat';

assert.equal(shanghaiDateTimeToIso('2026-12-09T09:00'), '2026-12-09T01:00:00.000Z');
assert.equal(shanghaiDateTimeToIso('2026-12-09T17:30'), '2026-12-09T09:30:00.000Z');
assert.equal(shanghaiDateTimeToIso('2026-02-30T09:00'), null);
assert.equal(shanghaiDateTimeToIso('2026-12-09T24:00'), null);
assert.equal(shanghaiDateTimeToIso('2026-12-09'), null);

const rendered = shanghaiDateTimeInput(new Date('2026-12-08T16:30:00.000Z'));
assert.equal(rendered, '2026-12-09T00:30');
assert.equal(bookingErrorMessage('VERIFIED_MEMBER_AUTH_REQUIRED').includes('已验证的校园账号'), true);
assert.equal(bookingErrorMessage('SCHEDULE_STALE').includes('过期'), true);
assert.equal(bookingErrorMessage('SPACE_TIME_CONFLICT').includes('已被'), true);
console.log('Booking client tests passed: Shanghai time conversion and fail-closed API messages.');
