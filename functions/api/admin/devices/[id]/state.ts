import { authenticateRequest, canManage, isSameOriginMutation, type AuthEnvironment } from '../../../../_shared/auth';
import { jsonResponse } from '../../../../_shared/deviceApi';

interface Context { request: Request; env: AuthEnvironment; params: { id: string } }

export async function onRequestPost({ request, env, params }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'DEVICE_SERVICE_UNAVAILABLE' }, 503);
  const actor = await authenticateRequest(request, env);
  if (!canManage(actor)) return jsonResponse({ error: 'ADMIN_AUTH_REQUIRED' }, 401);
  if (!isSameOriginMutation(request)) return jsonResponse({ error: 'SAME_ORIGIN_REQUIRED' }, 403);
  if (!env.DB.batch) return jsonResponse({ error: 'ATOMIC_DEVICE_WRITE_UNAVAILABLE' }, 503);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > 1024) return jsonResponse({ error: 'PAYLOAD_TOO_LARGE' }, 413);
  let body: { state?: unknown };
  try { body = JSON.parse(new TextDecoder().decode(bytes)) as typeof body; }
  catch { return jsonResponse({ error: 'INVALID_JSON' }, 400); }
  if (body.state !== 'suspended' && body.state !== 'retired') return jsonResponse({ error: 'INVALID_DEVICE_STATE' }, 400);
  const device = await env.DB.prepare('SELECT id,state FROM devices WHERE id=? LIMIT 1').bind(params.id).first<{ id: string; state: string }>();
  if (!device) return jsonResponse({ error: 'DEVICE_NOT_FOUND' }, 404);
  if (device.state === body.state) return jsonResponse({ device_id: params.id, state: body.state, idempotent_replay: true });
  const now = new Date().toISOString();
  try {
    const statements = [
      env.DB.prepare('UPDATE devices SET state=? WHERE id=?').bind(body.state, params.id),
      env.DB.prepare('UPDATE device_credentials SET revoked_at=? WHERE device_id=? AND revoked_at IS NULL').bind(now, params.id),
      env.DB.prepare('UPDATE device_status SET last_displayed_revision=NULL,updated_at=? WHERE device_id=?').bind(now, params.id),
      env.DB.prepare(`INSERT INTO audit_logs (id,actor_type,actor_id,action,resource_type,resource_id,metadata_json) VALUES(?,'user',?,?, 'device',?,'{}')`)
        .bind(`audit_${crypto.randomUUID()}`, actor.id, body.state === 'retired' ? 'device.retire' : 'device.suspend', params.id),
    ];
    if (body.state === 'retired') statements.push(env.DB.prepare(`UPDATE device_bindings SET revoked_at=?,revoked_by=?,revoke_reason='device retired' WHERE device_id=? AND revoked_at IS NULL`).bind(now, actor.id, params.id));
    await env.DB.batch(statements);
  } catch { return jsonResponse({ error: 'DEVICE_STATE_UPDATE_FAILED' }, 500); }
  return jsonResponse({ device_id: params.id, state: body.state, idempotent_replay: false });
}
