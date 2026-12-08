import { hashCredentialForStorage, isSameOriginMutation, type AuthEnvironment } from '../../_shared/auth';
import { jsonResponse } from '../../_shared/deviceApi';

interface Context { request: Request; env: AuthEnvironment }

function sessionCookie(request: Request): string | null {
  for (const part of request.headers.get('cookie')?.split(';') ?? []) {
    const [key, ...value] = part.trim().split('=');
    if (key === 'mac_session') return value.join('=') || null;
  }
  return null;
}

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  if (!isSameOriginMutation(request)) return jsonResponse({ error: 'SAME_ORIGIN_REQUIRED' }, 403);
  if (!env.DB) return jsonResponse({ error: 'AUTH_UNAVAILABLE' }, 503);
  const token = sessionCookie(request);
  if (token) {
    const tokenHash = await hashCredentialForStorage(token);
    await env.DB.prepare(`UPDATE user_sessions SET revoked_at=? WHERE token_hash=? AND revoked_at IS NULL`)
      .bind(new Date().toISOString(), tokenHash).run();
  }
  return new Response(null, {
    status: 204,
    headers: {
      'cache-control': 'no-store',
      'set-cookie': 'mac_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0',
    },
  });
}
