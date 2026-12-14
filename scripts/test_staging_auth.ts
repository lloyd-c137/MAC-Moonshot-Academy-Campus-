import assert from 'node:assert/strict';
import { onRequestGet as authMe } from '../functions/api/auth/me';
import { onRequestPost as stagingLogin } from '../functions/api/auth/staging-session';
import { onRequestPost as logout } from '../functions/api/auth/logout';
import type { AuthDatabase } from '../functions/_shared/auth';

type SessionRow = { id: string; user_id: string; token_hash: string; expires_at: string };
class Statement {
  values: unknown[] = [];
  constructor(readonly sql: string, private readonly db: MockDb) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  first<T>() { return this.db.first<T>(this.sql, this.values); }
  all<T>() { return Promise.resolve({ results: [] as T[] }); }
  run() { this.db.runs.push({ sql: this.sql, values: this.values }); return Promise.resolve({ success: true, meta: { changes: 1 } }); }
}
class MockDb implements AuthDatabase {
  sessions = new Map<string, SessionRow>();
  revoked = new Set<string>();
  attempts = 0;
  runs: Array<{ sql: string; values: unknown[] }> = [];
  prepare(sql: string) { return new Statement(sql, this); }
  async first<T>(sql: string, values: unknown[]): Promise<T | null> {
    if (sql.includes('staging_auth_attempts')) return { attempt_count: ++this.attempts } as T;
    if (sql.includes('FROM user_sessions')) {
      const row = this.sessions.get(String(values[0]));
      return (row && !this.revoked.has(row.token_hash) && Date.parse(row.expires_at) > Date.now() ? { id: row.user_id, role: row.user_id === 'staging-admin' ? 'admin' : 'member' } : null) as T | null;
    }
    return null;
  }
  async batch(rawStatements: Parameters<NonNullable<AuthDatabase['batch']>>[0]) {
    const statements = rawStatements as Statement[];
    for (const statement of statements) {
      this.runs.push({ sql: statement.sql, values: statement.values });
      if (statement.sql.includes('INSERT INTO user_sessions')) {
        const [id, user_id, token_hash, expires_at] = statement.values as [string, string, string, string];
        this.sessions.set(token_hash, { id, user_id, token_hash, expires_at });
      }
    }
    return statements.map(() => ({ success: true, meta: { changes: 1 } }));
  }
}

const db = new MockDb();
const env = {
  DB: db,
  MAC_ENV: 'staging',
  STAGING_ADMIN_LOGIN_SECRET: 'admin-access-secret-with-at-least-32-chars',
  STAGING_MEMBER_LOGIN_SECRET: 'member-access-secret-with-at-least-32-chars',
  STAGING_MEMBER2_LOGIN_SECRET: 'second-member-secret-with-at-least-32-chars',
};
const post = (body: unknown, origin: string | null = 'https://mac-preview.pages.dev') => new Request('https://mac-preview.pages.dev/api/auth/staging-session', {
  method: 'POST', headers: { ...(origin ? { origin } : {}), 'content-type': 'application/json' }, body: JSON.stringify(body),
});

assert.equal((await stagingLogin({ request: post({ accessCode: env.STAGING_ADMIN_LOGIN_SECRET }), env: { ...env, MAC_ENV: 'production' } })).status, 404);
assert.equal((await stagingLogin({ request: post({ accessCode: env.STAGING_ADMIN_LOGIN_SECRET }), env: { ...env, STAGING_MEMBER2_LOGIN_SECRET: env.STAGING_MEMBER_LOGIN_SECRET } })).status, 404);
assert.equal((await stagingLogin({ request: post({ accessCode: env.STAGING_ADMIN_LOGIN_SECRET }), env: { ...env, STAGING_MEMBER2_LOGIN_SECRET: 'short' } })).status, 404);
assert.equal((await stagingLogin({ request: post({ accessCode: env.STAGING_ADMIN_LOGIN_SECRET }, 'https://attacker.test'), env })).status, 403);
assert.equal((await stagingLogin({ request: post({ accessCode: env.STAGING_ADMIN_LOGIN_SECRET }, null), env })).status, 403);

const callerChosenRole = await stagingLogin({ request: post({ role: 'admin', accessCode: env.STAGING_MEMBER_LOGIN_SECRET }), env });
assert.equal(callerChosenRole.status, 200);
const memberBody = await callerChosenRole.json() as { user: { id: string; role: string } };
assert.deepEqual(memberBody.user, { id: 'staging-member', role: 'member' });
const memberCookie = callerChosenRole.headers.get('set-cookie')!;
assert.match(memberCookie, /HttpOnly; Secure; SameSite=Lax/);
const me = await authMe({ request: new Request('https://mac-preview.pages.dev/api/auth/me', { headers: { cookie: memberCookie.split(';')[0] } }), env });
assert.deepEqual(await me.json(), { authenticated: true, user: { id: 'staging-member', role: 'member' }, stagingLoginEnabled: true });

const adminLogin = await stagingLogin({ request: post({ accessCode: env.STAGING_ADMIN_LOGIN_SECRET }), env });
assert.equal(adminLogin.status, 200);
assert.deepEqual((await adminLogin.json() as { user: unknown }).user, { id: 'staging-admin', role: 'admin' });
assert.equal(db.runs.filter((item) => item.sql.includes('INSERT INTO user_sessions')).length, 2);
assert.ok(db.runs.every((item) => !item.values.some((value) => value === env.STAGING_ADMIN_LOGIN_SECRET || value === env.STAGING_MEMBER_LOGIN_SECRET)));
const secondMember = await stagingLogin({ request: post({ accessCode: env.STAGING_MEMBER2_LOGIN_SECRET }), env });
assert.equal(secondMember.status, 200);
assert.deepEqual((await secondMember.json() as { user: unknown }).user, { id: 'staging-member-2', role: 'member' });
const secondMemberCookie = secondMember.headers.get('set-cookie')!.split(';')[0];
const secondMemberSession = [...db.sessions.values()].find((row) => row.user_id === 'staging-member-2')!;
secondMemberSession.expires_at = '2000-01-01T00:00:00.000Z';
const expired = await authMe({ request: new Request('https://mac-preview.pages.dev/api/auth/me', { headers: { cookie: secondMemberCookie } }), env });
assert.equal((await expired.json() as { authenticated: boolean }).authenticated, false);
const revokedMember = await stagingLogin({ request: post({ accessCode: env.STAGING_MEMBER2_LOGIN_SECRET }), env });
const revokedMemberCookie = revokedMember.headers.get('set-cookie')!.split(';')[0];
const revokedMemberSession = [...db.sessions.values()].find((row) => row.user_id === 'staging-member-2' && Date.parse(row.expires_at) > Date.now())!;
db.revoked.add(revokedMemberSession.token_hash);
const revoked = await authMe({ request: new Request('https://mac-preview.pages.dev/api/auth/me', { headers: { cookie: revokedMemberCookie } }), env });
assert.equal((await revoked.json() as { authenticated: boolean }).authenticated, false);

const denied = await stagingLogin({ request: post({ accessCode: 'incorrect-access-code' }), env });
assert.equal(denied.status, 401);
for (let attempt = 0; attempt < 8; attempt += 1) await stagingLogin({ request: post({ accessCode: 'incorrect-access-code' }), env });
assert.equal((await stagingLogin({ request: post({ accessCode: 'incorrect-access-code' }), env })).status, 429);

const loggedOut = await logout({ request: new Request('https://mac-preview.pages.dev/api/auth/logout', { method: 'POST', headers: { origin: 'https://mac-preview.pages.dev', cookie: memberCookie.split(';')[0] } }), env });
assert.equal(loggedOut.status, 204);
assert.match(loggedOut.headers.get('set-cookie')!, /Max-Age=0/);
console.log('Staging auth PASS: staging-only role-bound secrets, same-origin, rate limit, hashed session, secure cookie, logout.');
