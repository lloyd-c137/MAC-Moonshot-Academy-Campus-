import { boundDevice, jsonResponse, type DeviceApiEnvironment } from '../../../_shared/deviceApi';

interface Context { request: Request; env: DeviceApiEnvironment }
interface DisplayResult { local_date?: unknown; frame_revision?: unknown }

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'DEVICE_SERVICE_UNAVAILABLE' }, 503);
  const actor = await boundDevice(request, env);
  if (!actor) return jsonResponse({ error: 'DEVICE_AUTH_OR_BINDING_REQUIRED' }, 401);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > 1024) return jsonResponse({ error: 'PAYLOAD_TOO_LARGE' }, 413);
  let body: DisplayResult;
  try { body = JSON.parse(new TextDecoder().decode(bytes)) as DisplayResult; } catch { return jsonResponse({ error: 'INVALID_JSON' }, 400); }
  if (typeof body.local_date !== 'string' || typeof body.frame_revision !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.local_date) || !/^sha256:[a-f0-9]{64}$/.test(body.frame_revision)) return jsonResponse({ error: 'INVALID_DISPLAY_RESULT' }, 400);
  const frame = await env.DB.prepare(`SELECT 1 AS ok FROM device_frames f JOIN device_bindings b ON b.space_id=f.space_id AND b.device_id=? AND b.revoked_at IS NULL
    WHERE f.space_id=? AND f.local_date=? AND f.frame_revision=?`).bind(actor.id, actor.spaceId, body.local_date, body.frame_revision).first<{ ok: number }>();
  if (!frame) return jsonResponse({ error: 'FRAME_NOT_AUTHORIZED_FOR_DEVICE' }, 409);
  const now = new Date().toISOString();
  await env.DB.prepare('INSERT INTO device_status(device_id,last_displayed_revision,updated_at) VALUES(?,?,?) ON CONFLICT(device_id) DO UPDATE SET last_displayed_revision=excluded.last_displayed_revision,updated_at=excluded.updated_at').bind(actor.id, body.frame_revision, now).run();
  return jsonResponse({ ok: true, recorded_at: now });
}
