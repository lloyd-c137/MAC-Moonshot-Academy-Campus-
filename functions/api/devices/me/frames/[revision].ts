import { boundDevice, jsonResponse, sha256Hex, shanghaiDate, type DeviceApiEnvironment } from '../../../../_shared/deviceApi';

interface Context { request: Request; env: DeviceApiEnvironment; params: { revision: string } }

export async function onRequestGet({ request, env, params }: Context): Promise<Response> {
  if (!env.DB || !env.FRAMES) return jsonResponse({ error: 'DEVICE_FRAME_SERVICE_UNAVAILABLE' }, 503);
  const actor = await boundDevice(request, env);
  if (!actor) return jsonResponse({ error: 'DEVICE_AUTH_OR_BINDING_REQUIRED' }, 401);
  const revision = params.revision;
  if (!/^sha256:[a-f0-9]{64}$/.test(revision)) return jsonResponse({ error: 'INVALID_FRAME_REVISION' }, 400);
  const frame = await env.DB.prepare(`
    SELECT f.object_key, f.byte_length, f.sha256
    FROM device_frames f
    JOIN device_bindings b ON b.space_id=f.space_id AND b.device_id=? AND b.revoked_at IS NULL
    JOIN devices d ON d.id=b.device_id AND d.state='active'
    WHERE f.space_id=? AND f.frame_revision=? AND f.local_date=?
  `).bind(actor.id, actor.spaceId, revision, shanghaiDate()).first<{ object_key: string; byte_length: number; sha256: string }>();
  if (!frame) return jsonResponse({ error: 'FRAME_NOT_FOUND' }, 404);
  const object = await env.FRAMES.get(frame.object_key);
  if (!object) return jsonResponse({ error: 'FRAME_NOT_FOUND' }, 404);
  const bytes = await object.arrayBuffer();
  if (bytes.byteLength !== frame.byte_length || await sha256Hex(bytes) !== frame.sha256) return jsonResponse({ error: 'FRAME_INTEGRITY_FAILURE' }, 502);
  return new Response(bytes, { headers: { 'content-type': 'application/vnd.mac.mono1', 'content-length': String(bytes.byteLength), 'cache-control': 'private, no-store, max-age=0', 'x-frame-sha256': frame.sha256, 'x-content-type-options': 'nosniff' } });
}
