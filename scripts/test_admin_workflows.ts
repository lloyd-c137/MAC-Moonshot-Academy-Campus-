import assert from 'node:assert/strict';
import { onRequestPost as saveSource } from '../functions/api/admin/schedule-sources';
import { onRequestPost as savePolicy } from '../functions/api/admin/spaces/[spaceId]/policy';
import { onRequestGet as listBookings } from '../functions/api/admin/bookings';

class FakeStatement {
  values: unknown[] = [];
  constructor(readonly sql: string, readonly db: FakeDb) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  async first<T>() {
    if (this.sql.includes('FROM user_sessions')) {
      const role = this.db.role;
      return (role ? { id: role === 'admin' ? 'admin-user' : 'member-user', role } : null) as T | null;
    }
    if (this.sql.includes('FROM spaces WHERE id=?')) return (this.values[0] === 'NOPE' ? null : { id: this.values[0] }) as T | null;
    if (this.sql.includes('FROM schedule_sources WHERE space_id=?')) return (this.values[0] === 'M104'
      ? { id: 'fixed:M104', type: 'fixed', mode: 'production', external_place_id: null, sync_lock_until: null }
      : null) as T | null;
    return null;
  }
  async all<T>() { return { results: [] as T[] }; }
  async run() { return { success: true, meta: { changes: 1 } }; }
}
class FakeDb {
  role: 'admin' | 'member' | null = 'admin';
  batches: string[][] = [];
  prepare(sql: string) { return new FakeStatement(sql, this); }
  async batch(statements: FakeStatement[]) { this.batches.push(statements.map((statement) => statement.sql)); return statements.map(() => ({ success: true, meta: { changes: 1 } })); }
}
const db = new FakeDb();
const cookie = 'mac_session=test-session-token';
const post = (path: string, body: unknown, origin = 'https://mac-staging.example') => new Request(`https://mac-staging.example${path}`, {
  method: 'POST', headers: { cookie, origin, 'content-type': 'application/json' }, body: JSON.stringify(body),
});

const noOrigin = await saveSource({ request: post('/api/admin/schedule-sources', { spaceId: 'M100', type: 'fixed', mode: 'production' }, ''), env: { DB: db } });
assert.equal(noOrigin.status, 403, 'source mutation rejects missing/foreign Origin');
const needsConfirmation = await saveSource({ request: post('/api/admin/schedule-sources', { spaceId: 'M104', type: 'seiue', mode: 'production', externalPlaceId: '4321' }), env: { DB: db } });
assert.equal(needsConfirmation.status, 409, 'switching source requires explicit confirmation');
assert.equal(db.batches.length, 0, 'no source data is changed before confirmation');
const switched = await saveSource({ request: post('/api/admin/schedule-sources', { spaceId: 'M104', type: 'seiue', mode: 'production', externalPlaceId: '4321', confirmSourceSwitch: true }), env: { DB: db } });
assert.equal(switched.status, 200);
assert.ok(db.batches.at(-1)?.some((sql) => sql.includes("status='superseded'")), 'old calendar source is superseded in the atomic source switch');
assert.ok(db.batches.at(-1)?.some((sql) => sql.includes("schedule.source_configured")), 'source change is audited');
const batchCountAfterAdmin = db.batches.length;
db.role = 'member';
const memberSwitch = await saveSource({ request: post('/api/admin/schedule-sources', { spaceId: 'M100', type: 'fixed', mode: 'production' }), env: { DB: db } });
assert.equal(memberSwitch.status, 401, 'members cannot manage schedule sources');
const memberBookings = await listBookings({ request: new Request('https://mac-staging.example/api/admin/bookings', { headers: { cookie } }), env: { DB: db } });
assert.equal(memberBookings.status, 401, 'booking operations are admin-only');
assert.equal(db.batches.length, batchCountAfterAdmin, 'member requests perform no writes');

db.role = 'admin';
const policy = { bookable: true, openingHours: { mon: [{ start: '08:00', end: '18:00' }] }, bookingRules: { slot_minutes: 30, min_duration_minutes: 30, max_duration_minutes: 120, max_advance_days: 7, freshness_minutes: 30 } };
const unapprovedPolicy = await savePolicy({ request: post('/api/admin/spaces/M100/policy', policy), env: { DB: db }, params: { spaceId: 'M100' } });
assert.equal(unapprovedPolicy.status, 409, 'server does not enable a room without an approved-space allowlist');
const stillClosed = await savePolicy({ request: post('/api/admin/spaces/M100/policy', { ...policy, bookable: false }), env: { DB: db }, params: { spaceId: 'M100' } });
assert.equal(stillClosed.status, 200);
assert.ok(db.batches.at(-1)?.[0].includes('bookable=excluded.bookable'), 'closed policy is persisted through the existing policy row');

console.log('Admin workflow guards PASS: source switching confirmation, same-origin and role checks, auditable atomic source switch, and school-approved booking enablement.');
