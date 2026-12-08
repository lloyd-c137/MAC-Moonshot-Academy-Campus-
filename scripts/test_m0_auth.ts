import assert from 'node:assert/strict';
import {
  authenticateRequest,
  canBook,
  canManage,
  canReadSpace,
  hashCredentialForStorage,
  type AuthDatabase,
} from '../functions/_shared/auth';

const time = new Date('2026-12-08T10:00:00.000Z');
const memberToken = 'member-session-token-with-256-bits-or-more-00000001';
const deviceToken = 'device-bearer-token-with-256-bits-or-more-00000002';
const memberHash = await hashCredentialForStorage(memberToken);
const deviceHash = await hashCredentialForStorage(deviceToken);

const db: AuthDatabase = {
  prepare(sql: string) {
    if (sql.includes('FROM user_sessions')) assert.match(sql, /verified_at IS NOT NULL/);
    return {
      bind(...values: unknown[]) {
        const bound = {
          bind() { return bound; },
          async first<T>() {
            const tokenHash = values[0];
            if (sql.includes('FROM device_credentials')) {
              return (tokenHash === deviceHash ? { id: 'tab-01', space_id: 'M104', binding_revision: 3 } : null) as T | null;
            }
            if (sql.includes('FROM user_sessions')) {
              return (tokenHash === memberHash ? { id: 'user-01', role: 'member' } : null) as T | null;
            }
            return null;
          },
          async all<T>() { return { results: [] as T[] }; },
          async run() { return { success: true, meta: { changes: 1 } }; },
        };
        return bound;
      },
      async first<T>() { return null as T | null; },
      async all<T>() { return { results: [] as T[] }; },
      async run() { return { success: true, meta: { changes: 1 } }; },
    };
  },
};

assert.equal(await authenticateRequest(new Request('https://mac.example/api/private'), {}, time), null);
assert.equal(await authenticateRequest(new Request('https://mac.example/api/private'), { DB: db }, time), null);
const member = await authenticateRequest(new Request('https://mac.example/api/private', { headers: { cookie: `other=x; mac_session=${memberToken}` } }), { DB: db }, time);
assert.deepEqual(member, { type: 'user', id: 'user-01', role: 'member' });
assert.equal(canBook(member), true);
assert.equal(canManage(member), false);
assert.equal(canReadSpace(member, 'A114', false), true);

const device = await authenticateRequest(new Request('https://mac.example/api/private', { headers: { authorization: `Bearer ${deviceToken}` } }), { DB: db }, time);
assert.deepEqual(device, { type: 'device', id: 'tab-01', spaceId: 'M104', bindingRevision: 3 });
assert.equal(canReadSpace(device, 'M104', false), true);
assert.equal(canReadSpace(device, 'A114', true), false);
assert.equal(canManage(device), false);
assert.equal(canBook(device), false);

const admin = { type: 'user', id: 'admin-01', role: 'admin' } as const;
assert.equal(canManage(admin), true);
assert.equal(canBook(admin), true);
assert.equal(canReadSpace(null, 'M104', false), false);
assert.equal(canReadSpace(null, 'M104', true), true);
assert.equal(canReadSpace(admin, 'M104', false, false), false);
assert.match(await hashCredentialForStorage('a'.repeat(32)), /^[0-9a-f]{64}$/);
await assert.rejects(() => hashCredentialForStorage('too-short'), /32 characters/);
assert.equal(await authenticateRequest(new Request('https://mac.example/api/private', { headers: { authorization: 'Bearer invalid-token-value-long-enough-to-be-hashed' } }), { DB: db }, time), null);

console.log('M0 auth PASS: opaque hashed credentials, anonymous fail-closed, device binding isolation, and role policy.');
