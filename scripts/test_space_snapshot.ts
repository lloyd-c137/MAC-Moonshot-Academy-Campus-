import assert from 'node:assert/strict';
import { hashCredentialForStorage } from '../functions/_shared/auth';
import { onRequestGet } from '../functions/api/spaces/[id]/snapshot';
import { buildSpaceSnapshot, type SpaceCalendarEntry } from '../src/features/tab/spaceSnapshot';

const now = new Date('2026-12-08T02:00:00.000Z');
const source = { type: 'fixed' as const, mode: 'production' as const, data_state: 'valid' as const, coverage_start: '2026-12-08', coverage_end: '2026-12-15', last_success_at: '2026-12-08T01:00:00.000Z' };
const course: SpaceCalendarEntry = { id: 'course-1', space_id: 'M104', type: 'course', title: 'Design Lab', starts_at: '2026-12-08T01:00:00.000Z', ends_at: '2026-12-08T03:00:00.000Z', status: 'active', blocks_booking: 1 };
const publicEvent: SpaceCalendarEntry = { id: 'event-public', space_id: 'M104', type: 'event', title: 'Open Studio', starts_at: '2026-12-08T01:30:00.000Z', ends_at: '2026-12-08T02:30:00.000Z', status: 'active', blocks_booking: 1, visibility: 'public' };
const privateEvent: SpaceCalendarEntry = { ...publicEvent, id: 'event-private', title: 'Private planning', visibility: 'private', organizer_user_id: 'organizer-1' };
const projected = buildSpaceSnapshot({ spaceId: 'M104', spaceName: '一小步空间', now, source, entries: [course, publicEvent, privateEvent] });
assert.equal(projected.data_state, 'valid');
assert.equal(projected.display?.state, 'in_class');
assert.equal(projected.current_activity?.id, 'event-public');
assert.equal(projected.display?.currentActivity?.title, 'Open Studio');
assert.equal(projected.display?.currentActivity?.start, '09:30');
assert.equal(projected.next_activity, null);
assert.equal(projected.availability, 'occupied');
const privateView = buildSpaceSnapshot({ spaceId: 'M104', spaceName: '一小步空间', now, source, entries: [course, privateEvent], viewer: { userId: 'organizer-1' } });
assert.equal(privateView.current_activity?.id, 'event-private');
assert.equal(privateView.display?.currentActivity?.title, 'Private planning');
const stale = buildSpaceSnapshot({ spaceId: 'M104', spaceName: '一小步空间', now, source: { ...source, data_state: 'stale' }, entries: [course] });
assert.equal(stale.display?.state, 'stale');
assert.equal(stale.availability, 'unknown');
const unavailable = buildSpaceSnapshot({ spaceId: 'M104', spaceName: '一小步空间', now, source: null, entries: [] });
assert.equal(unavailable.availability, 'unknown');
const emptyValid = buildSpaceSnapshot({ spaceId: 'M104', spaceName: '一小步空间', now, source, entries: [] });
assert.equal(emptyValid.availability, 'open');

const token = 'mac-snapshot-member-token-0123456789-long';
const tokenHash = await hashCredentialForStorage(token);
class Statement {
  values: unknown[] = [];
  constructor(private sql: string, private db: MockDb) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  first<T>() { return this.db.first<T>(this.sql, this.values); }
  all<T>() { return this.db.all<T>(); }
  run() { return Promise.resolve({ success: true, meta: { changes: 1 } }); }
}
class MockDb {
  constructor(public publicReadable = false) {}
  prepare(sql: string) { return new Statement(sql, this); }
  async first<T>(sql: string, values: unknown[]): Promise<T | null> {
    if (sql.includes('FROM user_sessions')) return values[0] === tokenHash ? ({ id: 'member-1', role: 'member' } as T) : null;
    if (sql.includes('FROM spaces')) return ({ id: 'M104', name: '一小步空间', active: 1, public_readable: this.publicReadable ? 1 : 0 } as T);
    if (sql.includes('FROM schedule_sources')) return source as T;
    return null;
  }
  async all<T>() {
    const started = new Date(Date.now() - 60_000).toISOString();
    const ended = new Date(Date.now() + 60_000).toISOString();
    return { results: [{ id: 'course-api', space_id: 'M104', type: 'course', title: 'API Class', starts_at: started, ends_at: ended, status: 'active', blocks_booking: 1 } as T] };
  }
}
const closedEnv = { DB: new MockDb(false) };
const publicDenied = await onRequestGet({ request: new Request('https://mac.test/api/spaces/M104/snapshot'), env: closedEnv, params: { id: 'M104' } });
assert.equal(publicDenied.status, 404);
const authenticated = await onRequestGet({ request: new Request('https://mac.test/api/spaces/M104/snapshot', { headers: { cookie: `mac_session=${token}` } }), env: closedEnv, params: { id: 'M104' } });
assert.equal(authenticated.status, 200);
assert.equal((await authenticated.json() as { space_id: string }).space_id, 'M104');
const publicEnv = { DB: new MockDb(true) };
const publicAllowed = await onRequestGet({ request: new Request('https://mac.test/api/spaces/M104/snapshot'), env: publicEnv, params: { id: 'M104' } });
assert.equal(publicAllowed.status, 200);
console.log('M1 shared snapshot PASS: common schedule projection, activity privacy, stale/unknown availability, and public-space read policy.');
