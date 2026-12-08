import { boundDevice, jsonResponse, type DeviceApiEnvironment } from '../../../_shared/deviceApi';

interface Context { request: Request; env: DeviceApiEnvironment }

export async function onRequestGet({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'DEVICE_SERVICE_UNAVAILABLE' }, 503);
  const actor = await boundDevice(request, env);
  if (!actor) return jsonResponse({ error: 'DEVICE_AUTH_OR_BINDING_REQUIRED' }, 401);
  const row = await env.DB.prepare(`
    SELECT d.id AS device_id, b.space_id, b.binding_revision, d.firmware_version
    FROM devices d JOIN device_bindings b ON b.device_id=d.id AND b.revoked_at IS NULL
    WHERE d.id=? AND d.state='active'
  `).bind(actor.id).first<{ device_id: string; space_id: string; binding_revision: number; firmware_version: string | null }>();
  if (!row || row.space_id !== actor.spaceId || row.binding_revision !== actor.bindingRevision) return jsonResponse({ error: 'DEVICE_BINDING_CHANGED' }, 409);
  return jsonResponse({ schema_version: 1, device_id: row.device_id, space_id: row.space_id, binding_revision: row.binding_revision, firmware_version: row.firmware_version, poll_seconds: 3, heartbeat_seconds: 30 });
}
