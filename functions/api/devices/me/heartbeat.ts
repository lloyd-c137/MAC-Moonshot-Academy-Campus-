import { boundDevice, jsonResponse, type DeviceApiEnvironment } from '../../../_shared/deviceApi';

interface Context { request: Request; env: DeviceApiEnvironment }
interface Heartbeat { firmware_version?: unknown; rssi_dbm?: unknown; error_code?: unknown }

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'DEVICE_SERVICE_UNAVAILABLE' }, 503);
  const actor = await boundDevice(request, env);
  if (!actor) return jsonResponse({ error: 'DEVICE_AUTH_OR_BINDING_REQUIRED' }, 401);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > 1024) return jsonResponse({ error: 'PAYLOAD_TOO_LARGE' }, 413);
  let body: Heartbeat;
  try { body = JSON.parse(new TextDecoder().decode(bytes)) as Heartbeat; } catch { return jsonResponse({ error: 'INVALID_JSON' }, 400); }
  if ((body.firmware_version !== undefined && (typeof body.firmware_version !== 'string' || body.firmware_version.length > 64)) ||
      (body.rssi_dbm !== undefined && (!Number.isInteger(body.rssi_dbm) || Number(body.rssi_dbm) < -120 || Number(body.rssi_dbm) > 0)) ||
      (body.error_code !== undefined && (typeof body.error_code !== 'string' || body.error_code.length > 80))) return jsonResponse({ error: 'INVALID_HEARTBEAT' }, 400);
  const now = new Date().toISOString();
  await env.DB.prepare(`INSERT INTO device_status(device_id,last_heartbeat_at,last_error_code,last_error_at,updated_at)
    VALUES(?,?,?,?,?) ON CONFLICT(device_id) DO UPDATE SET last_heartbeat_at=excluded.last_heartbeat_at,
    last_error_code=COALESCE(excluded.last_error_code,device_status.last_error_code),last_error_at=COALESCE(excluded.last_error_at,device_status.last_error_at),updated_at=excluded.updated_at`).bind(actor.id, now, body.error_code ?? null, body.error_code ? now : null, now).run();
  if (typeof body.firmware_version === 'string') await env.DB.prepare('UPDATE devices SET firmware_version=? WHERE id=? AND state=\'active\'').bind(body.firmware_version, actor.id).run();
  return jsonResponse({ ok: true, received_at: now, next_heartbeat_seconds: 30 });
}
