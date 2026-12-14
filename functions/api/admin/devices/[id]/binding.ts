import { authenticateRequest, canManage, isSameOriginMutation, type AuthEnvironment } from '../../../../_shared/auth';
import { newDeviceToken, issueDeviceCredential } from '../../../../_shared/deviceAdmin';
import { jsonResponse } from '../../../../_shared/deviceApi';

interface Context { request: Request; env: AuthEnvironment; params: { id: string } }
interface BindingState { state: string; space_id: string | null; binding_revision: number | null; next_revision: number }

export async function onRequestPost({ request, env, params }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'DEVICE_SERVICE_UNAVAILABLE' }, 503);
  const actor = await authenticateRequest(request, env);
  if (!canManage(actor)) return jsonResponse({ error: 'ADMIN_AUTH_REQUIRED' }, 401);
  if (!isSameOriginMutation(request)) return jsonResponse({ error: 'SAME_ORIGIN_REQUIRED' }, 403);
  if (!env.DB.batch) return jsonResponse({ error: 'ATOMIC_DEVICE_WRITE_UNAVAILABLE' }, 503);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > 1024) return jsonResponse({ error: 'PAYLOAD_TOO_LARGE' }, 413);
  let body: { space_id?: unknown };
  try { body = JSON.parse(new TextDecoder().decode(bytes)) as typeof body; }
  catch { return jsonResponse({ error: 'INVALID_JSON' }, 400); }
  if (typeof body.space_id !== 'string' || !/^[A-Za-z0-9._:-]{1,96}$/.test(body.space_id)) return jsonResponse({ error: 'INVALID_SPACE_ID' }, 400);
  const current = await env.DB.prepare(`
    SELECT d.state,b.space_id,b.binding_revision,
      COALESCE((SELECT MAX(h.binding_revision) FROM device_bindings h WHERE h.device_id=d.id),0)+1 AS next_revision
    FROM devices d LEFT JOIN device_bindings b ON b.device_id=d.id AND b.revoked_at IS NULL WHERE d.id=? LIMIT 1
  `).bind(params.id).first<BindingState>();
  if (!current) return jsonResponse({ error: 'DEVICE_NOT_FOUND' }, 404);
  if (!['active', 'pending'].includes(current.state)) return jsonResponse({ error: 'DEVICE_STATE_DOES_NOT_ALLOW_BINDING' }, 409);
  const space = await env.DB.prepare('SELECT id FROM spaces WHERE id=? AND active=1').bind(body.space_id).first<{ id: string }>();
  if (!space) return jsonResponse({ error: 'SPACE_NOT_FOUND' }, 404);
  if (current.space_id === body.space_id) return jsonResponse({ device_id: params.id, space_id: body.space_id, binding_revision: current.binding_revision, idempotent_replay: true });

  const now = new Date().toISOString();
  const bindingId = `binding_${crypto.randomUUID()}`;
  const credentialId = `cred_${crypto.randomUUID()}`;
  const token = newDeviceToken();
  const tokenHash = await issueDeviceCredential(token);
  try {
    await env.DB.batch([
      env.DB.prepare(`UPDATE device_bindings SET revoked_at=?,revoked_by=?,revoke_reason='space migration' WHERE device_id=? AND revoked_at IS NULL`).bind(now, actor.id, params.id),
      env.DB.prepare(`INSERT INTO device_bindings (id,device_id,space_id,binding_revision,bound_at) VALUES(?,?,?,?,?)`).bind(bindingId, params.id, body.space_id, current.next_revision, now),
      env.DB.prepare(`UPDATE device_credentials SET revoked_at=? WHERE device_id=? AND revoked_at IS NULL`).bind(now, params.id),
      env.DB.prepare(`INSERT INTO device_credentials (id,device_id,token_hash) VALUES(?,?,?)`).bind(credentialId, params.id, tokenHash),
      env.DB.prepare(`UPDATE devices SET state='active' WHERE id=? AND state IN ('active','pending')`).bind(params.id),
      env.DB.prepare(`UPDATE device_status SET last_displayed_revision=NULL,updated_at=? WHERE device_id=?`).bind(now, params.id),
      env.DB.prepare(`INSERT INTO audit_logs (id,actor_type,actor_id,action,resource_type,resource_id,metadata_json) VALUES(?,'user',?,'device.rebind','device',?,?)`)
        .bind(`audit_${crypto.randomUUID()}`, actor.id, params.id, JSON.stringify({ fromSpaceId: current.space_id, toSpaceId: body.space_id, bindingRevision: current.next_revision })),
    ]);
  } catch { return jsonResponse({ error: 'DEVICE_BINDING_CONFLICT' }, 409); }
  return jsonResponse({ device_id: params.id, space_id: body.space_id, binding_revision: current.next_revision, device_token: token, token_shown_once: true, cache_must_be_replaced: true });
}
