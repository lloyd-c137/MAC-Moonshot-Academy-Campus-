import { authenticateRequest, canManage, isSameOriginMutation, type AuthEnvironment } from '../../_shared/auth';
import { newDeviceToken, issueDeviceCredential } from '../../_shared/deviceAdmin';
import { jsonResponse } from '../../_shared/deviceApi';

interface Context { request: Request; env: AuthEnvironment }
interface DeviceRecord { id: string; hardware_model: string | null; firmware_version: string | null; state: string; space_id: string | null; binding_revision: number | null; bound_at: string | null; revoked_at: string | null; last_heartbeat_at: string | null; last_displayed_revision: string | null; last_error_code: string | null }

export async function onRequestGet({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'DEVICE_SERVICE_UNAVAILABLE' }, 503);
  const actor = await authenticateRequest(request, env);
  if (!canManage(actor)) return jsonResponse({ error: 'ADMIN_AUTH_REQUIRED' }, 401);
  const results = await env.DB.prepare(`
    SELECT d.id,d.hardware_model,d.firmware_version,d.state,b.space_id,b.binding_revision,b.bound_at,b.revoked_at,
      st.last_heartbeat_at,st.last_displayed_revision,st.last_error_code
    FROM devices d LEFT JOIN device_bindings b ON b.device_id=d.id AND b.revoked_at IS NULL
    LEFT JOIN device_status st ON st.device_id=d.id ORDER BY d.created_at DESC LIMIT 200
  `).all<DeviceRecord>();
  return jsonResponse({ devices: results.results });
}

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'DEVICE_SERVICE_UNAVAILABLE' }, 503);
  const actor = await authenticateRequest(request, env);
  if (!canManage(actor)) return jsonResponse({ error: 'ADMIN_AUTH_REQUIRED' }, 401);
  if (!isSameOriginMutation(request)) return jsonResponse({ error: 'SAME_ORIGIN_REQUIRED' }, 403);
  if (!env.DB.batch) return jsonResponse({ error: 'ATOMIC_DEVICE_WRITE_UNAVAILABLE' }, 503);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > 2048) return jsonResponse({ error: 'PAYLOAD_TOO_LARGE' }, 413);
  let body: { space_id?: unknown; hardware_model?: unknown };
  try { body = JSON.parse(new TextDecoder().decode(bytes)) as typeof body; }
  catch { return jsonResponse({ error: 'INVALID_JSON' }, 400); }
  if (typeof body.space_id !== 'string' || !/^[A-Za-z0-9._:-]{1,96}$/.test(body.space_id) || typeof body.hardware_model !== 'string' || !body.hardware_model.trim() || body.hardware_model.length > 120) return jsonResponse({ error: 'INVALID_DEVICE' }, 400);
  const space = await env.DB.prepare('SELECT id FROM spaces WHERE id=? AND active=1').bind(body.space_id).first<{ id: string }>();
  if (!space) return jsonResponse({ error: 'SPACE_NOT_FOUND' }, 404);
  const deviceId = `tab_${crypto.randomUUID()}`;
  const bindingId = `binding_${crypto.randomUUID()}`;
  const credentialId = `cred_${crypto.randomUUID()}`;
  const token = newDeviceToken();
  const tokenHash = await issueDeviceCredential(token);
  const now = new Date().toISOString();
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO devices (id,hardware_model,state,created_at) VALUES(?,?,'active',?)`).bind(deviceId, body.hardware_model.trim(), now),
      env.DB.prepare(`INSERT INTO device_bindings (id,device_id,space_id,binding_revision,bound_at) VALUES(?,?,?,1,?)`).bind(bindingId, deviceId, body.space_id, now),
      env.DB.prepare(`INSERT INTO device_credentials (id,device_id,token_hash) VALUES(?,?,?)`).bind(credentialId, deviceId, tokenHash),
      env.DB.prepare(`INSERT INTO audit_logs (id,actor_type,actor_id,action,resource_type,resource_id,metadata_json) VALUES(?,'user',?,'device.register','device',?,?)`)
        .bind(`audit_${crypto.randomUUID()}`, actor.id, deviceId, JSON.stringify({ spaceId: body.space_id, hardwareModel: body.hardware_model.trim() })),
    ]);
  } catch { return jsonResponse({ error: 'DEVICE_OR_SPACE_ALREADY_BOUND' }, 409); }
  return jsonResponse({ device_id: deviceId, space_id: body.space_id, binding_revision: 1, device_token: token, token_shown_once: true }, 201);
}
