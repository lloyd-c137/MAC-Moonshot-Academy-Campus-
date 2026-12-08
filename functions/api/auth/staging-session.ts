import { authenticateRequest, isSameOriginMutation, type AuthDatabase, type AuthEnvironment } from '../../_shared/auth';
import { jsonResponse } from '../../_shared/deviceApi';
import { stagingLoginEnabled } from '../../_shared/stagingAuth';

interface Context {
  request: Request;
  env: AuthEnvironment & {
    MAC_ENV?: string;
    STAGING_ADMIN_LOGIN_SECRET?: string;
    STAGING_MEMBER_LOGIN_SECRET?: string;
  };
}

const SESSION_SECONDS = 8 * 60 * 60;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const encoder = new TextEncoder();

function equal(a: Uint8Array, b: Uint8Array): boolean {
  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) difference |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return difference === 0;
}

async function digest(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

async function consumeAttempt(db: AuthDatabase, request: Request, now: Date): Promise<boolean> {
  const address = request.headers.get('cf-connecting-ip') ?? 'unknown-client';
  const bucketHash = [...await digest(`mac-staging-auth-v1:${address}`)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const windowStart = new Date(Math.floor(now.getTime() / WINDOW_MS) * WINDOW_MS).toISOString();
  const result = await db.prepare(`
    INSERT INTO staging_auth_attempts (bucket_hash, window_started_at, attempt_count, updated_at)
    VALUES (?, ?, 1, ?)
    ON CONFLICT(bucket_hash) DO UPDATE SET
      attempt_count=CASE WHEN staging_auth_attempts.window_started_at=excluded.window_started_at THEN staging_auth_attempts.attempt_count+1 ELSE 1 END,
      window_started_at=excluded.window_started_at,
      updated_at=excluded.updated_at
    RETURNING attempt_count
  `).bind(bucketHash, windowStart, now.toISOString()).first<{ attempt_count: number }>();
  return (result?.attempt_count ?? MAX_ATTEMPTS + 1) <= MAX_ATTEMPTS;
}

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  if (!stagingLoginEnabled(env)) return jsonResponse({ error: 'STAGING_LOGIN_DISABLED' }, 404);
  if (!env.DB?.batch) return jsonResponse({ error: 'AUTH_UNAVAILABLE' }, 503);
  if (!isSameOriginMutation(request)) return jsonResponse({ error: 'SAME_ORIGIN_REQUIRED' }, 403);
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) return jsonResponse({ error: 'JSON_REQUIRED' }, 415);
  const raw = await request.text();
  if (raw.length > 1024) return jsonResponse({ error: 'PAYLOAD_TOO_LARGE' }, 413);
  let body: { accessCode?: unknown };
  try { body = JSON.parse(raw) as typeof body; }
  catch { return jsonResponse({ error: 'INVALID_JSON' }, 400); }
  const accessCode = typeof body.accessCode === 'string' ? body.accessCode : '';
  if (!accessCode || accessCode.length > 512) return jsonResponse({ error: 'INVALID_ACCESS_CODE' }, 400);

  const now = new Date();
  if (!await consumeAttempt(env.DB, request, now)) return jsonResponse({ error: 'RATE_LIMITED' }, 429, { 'retry-after': '900' });
  const candidates = [
    { role: 'admin' as const, subject: 'admin', name: 'MAC Staging Admin', secret: env.STAGING_ADMIN_LOGIN_SECRET! },
    { role: 'member' as const, subject: 'member', name: 'MAC Staging Member', secret: env.STAGING_MEMBER_LOGIN_SECRET! },
  ];
  const submittedDigest = await digest(accessCode);
  let matched: (typeof candidates)[number] | undefined;
  for (const candidate of candidates) {
    if (equal(submittedDigest, await digest(candidate.secret))) matched = candidate;
  }
  if (!matched) return jsonResponse({ error: 'INVALID_ACCESS_CODE' }, 401);

  const existingSession = await authenticateRequest(request, env, now);
  if (existingSession?.type === 'device') return jsonResponse({ error: 'DEVICE_SESSION_CANNOT_LOGIN' }, 403);
  const token = randomToken();
  const tokenHash = [...await digest(token)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const expiresAt = new Date(now.getTime() + SESSION_SECONDS * 1000).toISOString();
  const userId = `staging-${matched.subject}`;
  try {
    await env.DB.batch([
      env.DB.prepare(`
        INSERT INTO users (id, identity_provider, provider_subject, role, display_name, state, verified_at)
        VALUES (?, 'mac-staging-test', ?, ?, ?, 'active', ?)
        ON CONFLICT(identity_provider, provider_subject) DO UPDATE SET
          role=excluded.role, display_name=excluded.display_name, state='active', verified_at=excluded.verified_at
      `).bind(userId, matched.subject, matched.role, matched.name, now.toISOString()),
      env.DB.prepare(`INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`)
        .bind(`session_${crypto.randomUUID()}`, userId, tokenHash, expiresAt),
      env.DB.prepare(`INSERT INTO audit_logs (id, actor_type, actor_id, action, resource_type, resource_id, metadata_json) VALUES (?, 'user', ?, 'auth.staging_login', 'user', ?, '{}')`)
        .bind(`audit_${crypto.randomUUID()}`, userId, userId),
    ]);
  } catch {
    return jsonResponse({ error: 'SESSION_ISSUE_FAILED' }, 503);
  }

  return jsonResponse({ authenticated: true, user: { id: userId, role: matched.role }, expiresAt }, 200, {
      'cache-control': 'no-store',
      'set-cookie': `mac_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_SECONDS}`,
  });
}
