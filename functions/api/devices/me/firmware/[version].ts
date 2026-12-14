import { boundDevice, jsonResponse, sha256Hex, verifyFirmwareReleaseSignature, type DeviceApiEnvironment } from '../../../../_shared/deviceApi';

interface Context { request: Request; env: DeviceApiEnvironment; params: { version: string } }
interface ReleaseRow { object_key: string; version: string; hardware_model: string; sha256: string; signature: string; signature_algorithm: string; signing_key_id: string | null; byte_length: number | null; minimum_version: string | null }

export async function onRequestGet({ request, env, params }: Context): Promise<Response> {
  if (!env.DB || !env.FIRMWARE) return jsonResponse({ error: 'FIRMWARE_SERVICE_UNAVAILABLE' }, 503);
  if (!env.OTA_PUBLIC_KEY) return jsonResponse({ error: 'OTA_SIGNATURE_VERIFIER_UNAVAILABLE' }, 503);
  const device = await boundDevice(request, env);
  if (!device) return jsonResponse({ error: 'DEVICE_AUTH_OR_BINDING_REQUIRED' }, 401);
  const release = await env.DB.prepare(`
    SELECT r.object_key,r.version,r.hardware_model,r.sha256,r.signature,r.signature_algorithm,r.signing_key_id,r.byte_length,r.minimum_version
    FROM devices d JOIN firmware_releases r ON r.hardware_model=d.hardware_model AND r.version=? AND r.state='published'
    WHERE d.id=? AND d.state='active' LIMIT 1
  `).bind(params.version, device.id).first<ReleaseRow>();
  if (!release) return jsonResponse({ error: 'FIRMWARE_RELEASE_NOT_FOUND' }, 404);
  if (!release.byte_length || release.signature_algorithm !== 'ed25519' || !release.signing_key_id || !/^[a-f0-9]{64}$/.test(release.sha256)) return jsonResponse({ error: 'FIRMWARE_RELEASE_METADATA_INVALID' }, 503);
  const object = await env.FIRMWARE.get(release.object_key);
  if (!object) return jsonResponse({ error: 'FIRMWARE_OBJECT_NOT_FOUND' }, 404);
  const bytes = await object.arrayBuffer();
  if (bytes.byteLength !== release.byte_length || await sha256Hex(bytes) !== release.sha256) return jsonResponse({ error: 'FIRMWARE_INTEGRITY_FAILURE' }, 502);
  if (!await verifyFirmwareReleaseSignature({
    version: release.version, hardware_model: release.hardware_model, sha256: release.sha256,
    byte_length: release.byte_length, minimum_version: release.minimum_version, signing_key_id: release.signing_key_id,
  }, release.signature, env.OTA_PUBLIC_KEY)) return jsonResponse({ error: 'FIRMWARE_SIGNATURE_INVALID' }, 502);
  return new Response(bytes, { headers: {
    'content-type': 'application/octet-stream', 'content-length': String(bytes.byteLength),
    'cache-control': 'private, no-store, max-age=0', 'x-content-type-options': 'nosniff',
    'x-firmware-sha256': release.sha256, 'x-firmware-version': release.version,
    'x-firmware-signature-algorithm': release.signature_algorithm, 'x-firmware-signing-key-id': release.signing_key_id,
  } });
}
