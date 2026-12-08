import { boundDevice, jsonResponse, type DeviceApiEnvironment } from '../../../_shared/deviceApi';

interface Context { request: Request; env: DeviceApiEnvironment }
interface UpdateReport { version?: unknown; result?: unknown; error_code?: unknown }

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'DEVICE_SERVICE_UNAVAILABLE' }, 503);
  const device = await boundDevice(request, env);
  if (!device) return jsonResponse({ error: 'DEVICE_AUTH_OR_BINDING_REQUIRED' }, 401);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > 1024) return jsonResponse({ error: 'PAYLOAD_TOO_LARGE' }, 413);
  let body: UpdateReport;
  try { body = JSON.parse(new TextDecoder().decode(bytes)) as UpdateReport; }
  catch { return jsonResponse({ error: 'INVALID_JSON' }, 400); }
  if (typeof body.version !== 'string' || body.version.length > 64 || !['installed', 'failed', 'rolled_back'].includes(String(body.result)) ||
      (body.error_code !== undefined && (typeof body.error_code !== 'string' || body.error_code.length > 80))) return jsonResponse({ error: 'INVALID_UPDATE_RESULT' }, 400);
  const release = await env.DB.prepare(`SELECT r.version FROM devices d JOIN firmware_releases r ON r.hardware_model=d.hardware_model
    WHERE d.id=? AND r.version=? AND r.state='published' LIMIT 1`).bind(device.id, body.version).first<{ version: string }>();
  if (!release) return jsonResponse({ error: 'RELEASE_NOT_AUTHORIZED_FOR_DEVICE' }, 409);
  const now = new Date().toISOString();
  const state = body.result as 'installed' | 'failed' | 'rolled_back';
  await env.DB.prepare(`INSERT INTO device_status (device_id,last_ota_version,last_ota_result,last_ota_error,last_ota_at,updated_at)
    VALUES(?,?,?,?,?,?) ON CONFLICT(device_id) DO UPDATE SET last_ota_version=excluded.last_ota_version,last_ota_result=excluded.last_ota_result,
      last_ota_error=excluded.last_ota_error,last_ota_at=excluded.last_ota_at,updated_at=excluded.updated_at`)
    .bind(device.id, body.version, state, body.error_code ?? null, now, now).run();
  if (state === 'installed') await env.DB.prepare(`UPDATE devices SET firmware_version=? WHERE id=? AND state='active'`).bind(body.version, device.id).run();
  await env.DB.prepare(`INSERT INTO audit_logs (id,actor_type,actor_id,action,resource_type,resource_id,metadata_json) VALUES(?,'device',?,'firmware.update_result','device',?,?)`)
    .bind(`audit_${crypto.randomUUID()}`, device.id, device.id, JSON.stringify({ version: body.version, result: state, reported: true })).run();
  return jsonResponse({ ok: true, accepted: true, reported_state: state, recorded_at: now });
}
