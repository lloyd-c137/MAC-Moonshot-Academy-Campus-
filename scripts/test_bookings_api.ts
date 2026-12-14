import assert from 'node:assert/strict';
import { hashCredentialForStorage } from '../functions/_shared/auth';
import { onRequestPost as createBooking } from '../functions/api/bookings';
import { onRequestPost as cancelBooking } from '../functions/api/bookings/[id]/cancel';
import { onRequestGet as getMyBookings } from '../functions/api/me/bookings';

const token = 'mac-booking-member-token-0123456789-long';
const tokenHash = await hashCredentialForStorage(token);

const now = new Date();
const shanghaiYmd = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
const tomorrowYmd = shanghaiYmd(tomorrow);
const weekdayKey = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', weekday: 'short' }).format(tomorrow).toLowerCase();

const fixturePolicy = {
  id: 'M104', active: 1, bookable: 1,
  opening_hours_json: JSON.stringify({ [weekdayKey]: [{ start: '08:00', end: '17:00' }] }),
  booking_rules_json: JSON.stringify({ slot_minutes: 30, min_duration_minutes: 30, max_duration_minutes: 120, max_advance_days: 7, freshness_minutes: 1440 }),
  data_state: 'valid', coverage_start: shanghaiYmd(yesterday), coverage_end: shanghaiYmd(nextWeek), last_success_at: now.toISOString(),
};
class Statement {
  values: unknown[] = [];
  constructor(private sql: string, private db: MockDb) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  first<T>() { return this.db.first<T>(this.sql, this.values); }
  all<T>() { return this.db.all<T>(); }
  run() { return Promise.resolve({ success: true, meta: { changes: 1 } }); }
}
class MockDb {
  batches = 0;
  mode: 'normal' | 'conflict' | 'replay' = 'normal';
  owner = 'other-user';
  prepare(sql: string) { return new Statement(sql, this); }
  async first<T>(sql: string, values: unknown[]): Promise<T | null> {
    if (sql.includes('FROM user_sessions')) return values[0] === tokenHash ? ({ id: 'member-1', role: 'member' } as T) : null;
    if (sql.includes('WHERE b.idempotency_key=? AND b.user_id=?')) return this.mode === 'replay' ? ({ id: 'book-existing', status: 'confirmed', space_id: 'M104', starts_at: `${tomorrowYmd}T01:00:00.000Z`, ends_at: `${tomorrowYmd}T03:00:00.000Z` } as T) : null;
    if (sql.includes('FROM spaces s LEFT JOIN space_policies')) return fixturePolicy as T;
    if (sql.includes('WHERE b.id=?')) return ({ id: 'book-existing', user_id: this.owner, calendar_entry_id: 'cal-existing', status: 'confirmed', ends_at: `${tomorrowYmd}T03:00:00.000Z` } as T);
    return null;
  }
  async all<T>() { return { results: [{ id: 'book-existing', status: 'confirmed', purpose: null, space_id: 'M104', space_name: '一小步空间', starts_at: `${tomorrowYmd}T01:00:00.000Z`, ends_at: `${tomorrowYmd}T03:00:00.000Z`, updated_at: now.toISOString() } as T] }; }
  async batch() {
    this.batches += 1;
    if (this.mode === 'conflict') throw new Error('SPACE_TIME_CONFLICT');
    return [{ success: true, meta: { changes: 1 } }, { success: true, meta: { changes: 1 } }, { success: true, meta: { changes: 1 } }];
  }
}
const db = new MockDb();
const env = { DB: db };
const request = (url: string, init?: RequestInit, origin = true) => new Request(url, {
  ...init,
  headers: { ...(origin ? { origin: 'https://mac.test' } : {}), cookie: `mac_session=${token}`, ...(init?.headers as Record<string, string> | undefined) },
});
const goodBody = JSON.stringify({ space_id: 'M104', starts_at: `${tomorrowYmd}T09:00:00+08:00`, ends_at: `${tomorrowYmd}T11:00:00+08:00`, purpose: 'Club work' });

assert.equal((await createBooking({ request: new Request('https://mac.test/api/bookings', { method: 'POST', body: goodBody }), env })).status, 401);
assert.equal((await createBooking({ request: request('https://mac.test/api/bookings', { method: 'POST', headers: { 'idempotency-key': 'no-origin' }, body: goodBody }, false), env })).status, 403);
const created = await createBooking({ request: request('https://mac.test/api/bookings', { method: 'POST', headers: { 'idempotency-key': 'key-create-1' }, body: goodBody }), env });
assert.equal(created.status, 201);
assert.equal(db.batches, 1);
db.mode = 'conflict';
const conflict = await createBooking({ request: request('https://mac.test/api/bookings', { method: 'POST', headers: { 'idempotency-key': 'key-conflict-1' }, body: goodBody }), env });
assert.equal(conflict.status, 409);
db.mode = 'replay';
const replay = await createBooking({ request: request('https://mac.test/api/bookings', { method: 'POST', headers: { 'idempotency-key': 'key-create-1' }, body: goodBody }), env });
assert.equal(replay.status, 200);
assert.equal((await replay.json() as { idempotent_replay: boolean }).idempotent_replay, true);

db.mode = 'normal';
const wrongOwner = await cancelBooking({ request: request('https://mac.test/api/bookings/book-existing/cancel', { method: 'POST' }), env, params: { id: 'book-existing' } });
assert.equal(wrongOwner.status, 403);
const ownDb = new MockDb();
ownDb.owner = 'member-1';
const ownCancel = await cancelBooking({ request: request('https://mac.test/api/bookings/book-existing/cancel', { method: 'POST' }), env: { DB: ownDb }, params: { id: 'book-existing' } });
assert.equal(ownCancel.status, 200);
const mine = await getMyBookings({ request: request('https://mac.test/api/me/bookings'), env: { DB: ownDb } });
assert.equal(mine.status, 200);
assert.equal((await mine.json() as { bookings: Array<{ id: string }> }).bookings[0].id, 'book-existing');
console.log('M4 booking API PASS: verified-member gate, CSRF guard, idempotent create, conflict response, owner-only cancel, and private booking list.');
