import assert from 'node:assert/strict';
import { hashCredentialForStorage } from '../functions/_shared/auth';
import { onRequestGet, onRequestPost } from '../functions/api/events';
import { onRequestPatch } from '../functions/api/admin/events/[id]';

const token = 'mac-event-admin-token-0123456789-very-long';
const tokenHash = await hashCredentialForStorage(token);
class Statement {
  values: unknown[] = [];
  constructor(private sql: string, private db: MockDb) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  first<T>() { return this.db.first<T>(this.sql, this.values); }
  all<T>() { return this.db.all<T>(this.sql); }
  run() { return Promise.resolve({ success: true, meta: { changes: 1 } }); }
}
class MockDb {
  batches = 0;
  event: { id: string; space_id: string; status: string } | null = null;
  prepare(sql: string) { return new Statement(sql, this); }
  async first<T>(sql: string, values: unknown[]): Promise<T | null> {
    if (sql.includes('FROM user_sessions')) return values[0] === tokenHash ? ({ id: 'admin-1', role: 'admin' } as T) : null;
    if (sql.includes("source='manual-event'")) return this.event as T | null;
    if (sql.includes('FROM spaces')) return values[0] === 'M104' ? ({ id: 'M104' } as T) : null;
    if (sql.includes('FROM events e JOIN calendar_entries ce')) return this.event ? ({ id: 'calendar-1', status: this.event.status } as T) : null;
    return null;
  }
  async all<T>(sql: string): Promise<{ results: T[] }> {
    if (!sql.includes('FROM events e JOIN calendar_entries ce')) return { results: [] };
    return { results: [{ id: 'evt-1', space_id: 'M104', title: 'Open Studio', description: null, starts_at: '2026-12-09T02:00:00.000Z', ends_at: '2026-12-09T03:00:00.000Z', visibility: 'public', status: 'active' } as T] };
  }
  async batch() { this.batches += 1; return [{ success: true }, { success: true }, { success: true }]; }
}
const db = new MockDb();
const env = { DB: db };
const adminRequest = (url: string, init?: RequestInit) => new Request(url, { ...init, headers: { origin: 'https://mac.test', cookie: `mac_session=${token}`, ...(init?.headers as Record<string, string> | undefined) } });

const anonymous = await onRequestGet({ request: new Request('https://mac.test/api/events'), env });
assert.equal(anonymous.status, 200);
assert.equal((await anonymous.json() as { events: Array<{ id: string }> }).events[0].id, 'evt-1');
const anonymousWrite = await onRequestPost({ request: new Request('https://mac.test/api/events', { method: 'POST' }), env });
assert.equal(anonymousWrite.status, 401);
const csrfWrite = await onRequestPost({ request: new Request('https://mac.test/api/events', { method: 'POST', headers: { cookie: `mac_session=${token}` } }), env });
assert.equal(csrfWrite.status, 403);

const validRequest = adminRequest('https://mac.test/api/events', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'idempotency-key': 'event-open-studio-1' },
  body: JSON.stringify({ space_id: 'M104', title: 'Open Studio', starts_at: '2026-12-09T02:00:00Z', ends_at: '2026-12-09T03:00:00Z', visibility: 'public' }),
});
const created = await onRequestPost({ request: validRequest, env });
assert.equal(created.status, 201);
assert.equal(db.batches, 1);
const badDate = await onRequestPost({ request: adminRequest('https://mac.test/api/events', {
  method: 'POST', headers: { 'idempotency-key': 'bad' }, body: JSON.stringify({ space_id: 'M104', title: 'Bad', starts_at: 'tomorrow', ends_at: 'later' }),
}), env });
assert.equal(badDate.status, 400);

db.event = { id: 'evt-existing', space_id: 'M104', status: 'active' };
const cancelled = await onRequestPatch({ request: adminRequest('https://mac.test/api/admin/events/evt-existing', { method: 'PATCH', body: JSON.stringify({ status: 'cancelled' }) }), env, params: { id: 'evt-existing' } });
assert.equal(cancelled.status, 200);
assert.equal(db.batches, 2);
console.log('M3 events PASS: public read, admin-only write contract, input validation, and atomic cancellation path.');
