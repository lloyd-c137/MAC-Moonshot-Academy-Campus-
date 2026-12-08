import assert from 'node:assert/strict';
import { hashCredentialForStorage } from '../functions/_shared/auth';
import { onRequestGet, onRequestPost } from '../functions/api/admin/devices';
import { onRequestPost as rebind } from '../functions/api/admin/devices/[id]/binding.ts';
import { onRequestPost as updateState } from '../functions/api/admin/devices/[id]/state.ts';

const token = 'mac-device-admin-token-0123456789-very-long';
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
  batches = 0;
  prepare(sql: string) { return new Statement(sql, this); }
  async first<T>(sql: string, values: unknown[]): Promise<T | null> {
    if (sql.includes('FROM user_sessions')) return values[0] === tokenHash ? ({ id: 'admin-1', role: 'admin' } as T) : null;
    if (sql.includes('FROM spaces')) return values[0] === 'M104' || values[0] === 'M105' ? ({ id: values[0] } as T) : null;
    if (sql.includes('SELECT d.state,b.space_id')) return ({ state: 'active', space_id: 'M104', binding_revision: 1, next_revision: 2 } as T);
    if (sql.includes('SELECT id,state FROM devices')) return ({ id: 'tab-1', state: 'active' } as T);
    return null;
  }
  async all<T>() { return { results: [{ id: 'tab-1', hardware_model: 'board-1', state: 'active', space_id: 'M104' } as T] }; }
  async batch() { this.batches += 1; return Array.from({ length: 7 }, () => ({ success: true })); }
}
const db = new MockDb();
const env = { DB: db };
const adminRequest = (url: string, init?: RequestInit, includeOrigin = true) => new Request(url, {
  ...init, headers: { ...(includeOrigin ? { origin: 'https://mac.test' } : {}), cookie: `mac_session=${token}`, ...(init?.headers as Record<string, string> | undefined) },
});

const anonymous = await onRequestPost({ request: new Request('https://mac.test/api/admin/devices', { method: 'POST' }), env });
assert.equal(anonymous.status, 401);
const csrf = await onRequestPost({ request: adminRequest('https://mac.test/api/admin/devices', { method: 'POST', body: '{}' }, false), env });
assert.equal(csrf.status, 403);
const registered = await onRequestPost({ request: adminRequest('https://mac.test/api/admin/devices', {
  method: 'POST', body: JSON.stringify({ space_id: 'M104', hardware_model: 'board-1' }),
}), env });
assert.equal(registered.status, 201);
const registration = await registered.json() as { device_id: string; device_token: string; token_shown_once: boolean };
assert.ok(registration.device_id.startsWith('tab_'));
assert.equal(registration.device_token.length, 43);
assert.equal(registration.token_shown_once, true);

const rebound = await rebind({ request: adminRequest('https://mac.test/api/admin/devices/tab-1/binding', { method: 'POST', body: JSON.stringify({ space_id: 'M105' }) }), env, params: { id: 'tab-1' } });
assert.equal(rebound.status, 200);
assert.equal((await rebound.json() as { binding_revision: number; cache_must_be_replaced: boolean }).binding_revision, 2);
const suspended = await updateState({ request: adminRequest('https://mac.test/api/admin/devices/tab-1/state', { method: 'POST', body: JSON.stringify({ state: 'suspended' }) }), env, params: { id: 'tab-1' } });
assert.equal(suspended.status, 200);
const list = await onRequestGet({ request: adminRequest('https://mac.test/api/admin/devices'), env });
assert.equal(list.status, 200);
assert.equal(db.batches, 3);
console.log('M5 device admin PASS: admin-only registration, one-time token response, revisioned rebind/token rotation, suspend, and inventory read.');
