import { authenticateRequest, canManage, isSameOriginMutation, type AuthEnvironment } from '../../../_shared/auth';
import { compareFirmwareVersions, parseFirmwareVersion } from '../../../_shared/firmwareVersion';
import { jsonResponse, sha256Hex, verifyFirmwareReleaseSignature } from '../../../_shared/deviceApi';

const MAX_OTA_IMAGE_BYTES = 1_310_720;

interface Environment extends AuthEnvironment {
  OTA_PUBLIC_KEY?: string;
  OTA_SIGNING_KEY_ID?: string;
  FIRMWARE?: {
    put(key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
    delete?(key: string): Promise<void>;
  };
}
interface Context { request: Request; env: Environment }
interface Metadata {
  version?: unknown;
  hardware_model?: unknown;
  sha256?: unknown;
  signature?: unknown;
  signature_algorithm?: unknown;
  signing_key_id?: unknown;
  minimum_version?: unknown;
  byte_length?: unknown;
}

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  if (!env.DB || !env.FIRMWARE || !env.OTA_PUBLIC_KEY || !env.OTA_SIGNING_KEY_ID) return jsonResponse({ error: 'FIRMWARE_PUBLISH_UNAVAILABLE' }, 503);
  const actor = await authenticateRequest(request, env);
  if (!canManage(actor)) return jsonResponse({ error: 'ADMIN_AUTH_REQUIRED' }, 401);
  if (!isSameOriginMutation(request)) return jsonResponse({ error: 'SAME_ORIGIN_REQUIRED' }, 403);
  const contentLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_OTA_IMAGE_BYTES + 32_768) return jsonResponse({ error: 'PAYLOAD_TOO_LARGE' }, 413);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data;')) return jsonResponse({ error: 'MULTIPART_REQUIRED' }, 415);

  let form: FormData;
  try { form = await request.formData(); }
  catch { return jsonResponse({ error: 'INVALID_MULTIPART' }, 400); }
  const metadataValue = form.get('metadata');
  const image = form.get('firmware');
  if (typeof metadataValue !== 'string' || !image || typeof image !== 'object' || !('arrayBuffer' in image) || !('size' in image)) return jsonResponse({ error: 'FIRMWARE_AND_METADATA_REQUIRED' }, 400);
  const firmwareFile = image as File;
  if (firmwareFile.size <= 0 || firmwareFile.size > MAX_OTA_IMAGE_BYTES) return jsonResponse({ error: 'FIRMWARE_SIZE_INVALID' }, 413);

  let metadata: Metadata;
  try { metadata = JSON.parse(metadataValue) as Metadata; }
  catch { return jsonResponse({ error: 'INVALID_RELEASE_METADATA' }, 400); }
  const version = typeof metadata.version === 'string' ? metadata.version : '';
  const hardwareModel = typeof metadata.hardware_model === 'string' ? metadata.hardware_model : '';
  const digest = typeof metadata.sha256 === 'string' ? metadata.sha256 : '';
  const signature = typeof metadata.signature === 'string' ? metadata.signature : '';
  const keyId = typeof metadata.signing_key_id === 'string' ? metadata.signing_key_id : '';
  const minimumVersion = metadata.minimum_version == null ? null : typeof metadata.minimum_version === 'string' ? metadata.minimum_version : '';
  if (!parseFirmwareVersion(version) || !/^[A-Za-z0-9._-]{1,80}$/.test(hardwareModel) ||
      !/^[a-f0-9]{64}$/.test(digest) || metadata.signature_algorithm !== 'ed25519' ||
      !/^[A-Za-z0-9._-]{1,80}$/.test(keyId) || signature.length > 256 || !signature ||
      metadata.byte_length !== firmwareFile.size ||
      (minimumVersion !== null && (!minimumVersion || compareFirmwareVersions(version, minimumVersion) !== 1))) {
    return jsonResponse({ error: 'INVALID_RELEASE_METADATA' }, 400);
  }
  if (keyId !== env.OTA_SIGNING_KEY_ID) return jsonResponse({ error: 'SIGNING_KEY_ID_MISMATCH' }, 400);
  const bytes = await firmwareFile.arrayBuffer();
  const byteLength = bytes.byteLength;
  if (await sha256Hex(bytes) !== digest || !await verifyFirmwareReleaseSignature({
    version, hardware_model: hardwareModel, sha256: digest, byte_length: byteLength,
    minimum_version: minimumVersion, signing_key_id: keyId,
  }, signature, env.OTA_PUBLIC_KEY)) {
    return jsonResponse({ error: 'FIRMWARE_INTEGRITY_FAILURE' }, 422);
  }
  if (!env.DB.batch) return jsonResponse({ error: 'ATOMIC_RELEASE_WRITE_UNAVAILABLE' }, 503);
  const latest = await env.DB.prepare(`SELECT version FROM firmware_releases WHERE hardware_model=? AND state='published'`).bind(hardwareModel).all<{ version: string }>();
  if (latest.results.some((row) => compareFirmwareVersions(version, row.version) !== 1)) return jsonResponse({ error: 'RELEASE_VERSION_NOT_NEWER' }, 409);
  const duplicate = await env.DB.prepare('SELECT version FROM firmware_releases WHERE version=?').bind(version).first<{ version: string }>();
  if (duplicate) return jsonResponse({ error: 'RELEASE_VERSION_EXISTS' }, 409);

  const releaseId = `firmware_${crypto.randomUUID()}`;
  const objectKey = `releases/${hardwareModel}/${version}/${releaseId}/${digest}.bin`;
  try { await env.FIRMWARE.put(objectKey, bytes, { httpMetadata: { contentType: 'application/octet-stream' } }); }
  catch { return jsonResponse({ error: 'FIRMWARE_OBJECT_WRITE_FAILED' }, 503); }

  const publishedAt = new Date().toISOString();
  const [major, minor, patch] = parseFirmwareVersion(version)!;
  const existingMajor = `CAST(substr(r.version,1,instr(r.version,'.')-1) AS INTEGER)`;
  const existingRemainder = `substr(r.version,instr(r.version,'.')+1)`;
  const existingMinor = `CAST(substr(${existingRemainder},1,instr(${existingRemainder},'.')-1) AS INTEGER)`;
  const existingPatch = `CAST(substr(${existingRemainder},instr(${existingRemainder},'.')+1) AS INTEGER)`;
  try {
    const results = await env.DB.batch([
      env.DB.prepare(`INSERT INTO firmware_releases (id,version,hardware_model,object_key,sha256,signature,minimum_version,published_at,state,byte_length,signature_algorithm,signing_key_id)
        SELECT ?,?,?,?,?,?,?,?,'published',?,'ed25519',?
        WHERE NOT EXISTS (
          SELECT 1 FROM firmware_releases r WHERE r.hardware_model=? AND r.state='published' AND (
            ${existingMajor}>? OR
            (${existingMajor}=? AND ${existingMinor}>?) OR
            (${existingMajor}=? AND ${existingMinor}=? AND ${existingPatch}>=?)
          )
        )`).bind(releaseId, version, hardwareModel, objectKey, digest, signature, minimumVersion, publishedAt, bytes.byteLength, keyId, hardwareModel, major, major, minor, major, minor, patch),
      env.DB.prepare(`INSERT INTO audit_logs (id,actor_type,actor_id,action,resource_type,resource_id,metadata_json)
        SELECT ?,'user',?,'firmware.publish','firmware_release',?,? WHERE EXISTS (SELECT 1 FROM firmware_releases WHERE id=? AND state='published')`).bind(
          `audit_${crypto.randomUUID()}`, actor.id, releaseId,
          JSON.stringify({ version, hardwareModel, sha256: digest, byteLength: bytes.byteLength, signingKeyId: keyId }), releaseId,
        ),
    ]);
    if (results.some((result) => !result.success) || results[0]?.meta?.changes !== 1 || results[1]?.meta?.changes !== 1) throw new Error('Firmware publish batch failed or version lost a concurrent race.');
  } catch {
    try { await env.FIRMWARE.delete?.(objectKey); } catch { /* Unreferenced private objects are not downloadable. */ }
    return jsonResponse({ error: 'FIRMWARE_RELEASE_CONFLICT_OR_WRITE_FAILED' }, 409);
  }
  return jsonResponse({ release_id: releaseId, version, hardware_model: hardwareModel, byte_length: bytes.byteLength, sha256: digest, state: 'published' }, 201);
}
