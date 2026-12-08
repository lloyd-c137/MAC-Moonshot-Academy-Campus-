import { authenticateRequest, type AuthEnvironment } from '../../_shared/auth';
import { jsonResponse } from '../../_shared/deviceApi';
import { stagingLoginEnabled } from '../../_shared/stagingAuth';

interface Context { request: Request; env: AuthEnvironment & { MAC_ENV?: string; STAGING_ADMIN_LOGIN_SECRET?: string; STAGING_MEMBER_LOGIN_SECRET?: string; STAGING_MEMBER2_LOGIN_SECRET?: string } }

export async function onRequestGet({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'AUTH_UNAVAILABLE' }, 503);
  const actor = await authenticateRequest(request, env);
  return jsonResponse({
    authenticated: actor?.type === 'user',
    user: actor?.type === 'user' ? { id: actor.id, role: actor.role } : null,
    stagingLoginEnabled: stagingLoginEnabled(env),
  }, 200, { 'cache-control': 'no-store' });
}
