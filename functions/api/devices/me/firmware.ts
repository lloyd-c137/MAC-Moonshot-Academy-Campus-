import { boundDevice, jsonResponse, type DeviceApiEnvironment } from '../../../_shared/deviceApi';

interface Context { request: Request; env: DeviceApiEnvironment }
interface ReleaseRow { version: string; hardware_model: string; sha256: string; signature: string; signature_algorithm: 'ed25519'; signing_key_id: string | null; byte_length: number; minimum_version: string | null; published_at: string }

export async function onRequestGet({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'DEVICE_SERVICE_UNAVAILABLE' }, 503);
  const device = await boundDevice(request, env);
  if (!device) return jsonResponse({ error: 'DEVICE_AUTH_OR_BINDING_REQUIRED' }, 401);
  const release = await env.DB.prepare(`
    SELECT r.version,r.hardware_model,r.sha256,r.signature,r.signature_algorithm,r.signing_key_id,r.byte_length,r.minimum_version,r.published_at
    FROM devices d JOIN firmware_releases r ON r.hardware_model=d.hardware_model AND r.state='published' AND r.published_at IS NOT NULL
    WHERE d.id=? AND d.state='active' AND r.version<>COALESCE(d.firmware_version,'')
    ORDER BY r.published_at DESC LIMIT 1
  `).bind(device.id).first<ReleaseRow>();
  if (!release) return jsonResponse({ update_available: false });
  if (!release.byte_length || !/^[a-f0-9]{64}$/.test(release.sha256) || release.signature_algorithm !== 'ed25519' || !release.signing_key_id) return jsonResponse({ error: 'FIRMWARE_RELEASE_METADATA_INVALID' }, 503);
  return jsonResponse({
    update_available: true,
    version: release.version,
    hardware_model: release.hardware_model,
    minimum_version: release.minimum_version,
    byte_length: release.byte_length,
    sha256: release.sha256,
    signature_algorithm: release.signature_algorithm,
    signing_key_id: release.signing_key_id,
    signature: release.signature,
    path: `/api/devices/me/firmware/${encodeURIComponent(release.version)}`,
    published_at: release.published_at,
  });
}
