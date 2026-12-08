import assert from 'node:assert/strict';
import { hashCredentialForStorage } from '../functions/_shared/auth';
import { sha256Hex } from '../functions/_shared/deviceApi';
import { firmwareReleaseSigningPayload } from '../functions/_shared/firmwareRelease';
import { onRequestGet as getFirmware } from '../functions/api/devices/me/firmware';
import { onRequestGet as downloadFirmware } from '../functions/api/devices/me/firmware/[version].ts';
import { onRequestPost as postUpdateResult } from '../functions/api/devices/me/update-result';

const token = 'mac-ota-device-token-0123456789-very-long';
const tokenHash = await hashCredentialForStorage(token);
const bytes = new TextEncoder().encode('signed-ota-image');
const sha256 = await sha256Hex(bytes.buffer);
const signedMetadata = { version: '2.0.0', hardware_model: 'board-1', sha256, byte_length: bytes.byteLength, minimum_version: '1.0.0', signing_key_id: 'mac-ota-2026' };
const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
const signature = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, new TextEncoder().encode(firmwareReleaseSigningPayload(signedMetadata))));
const b64 = (value: Uint8Array) => btoa(String.fromCharCode(...value));

class Statement {
  values: unknown[] = [];
  constructor(private sql: string, private db: MockDb) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  first<T>() { return this.db.first<T>(this.sql, this.values); }
  all<T>() { return Promise.resolve({ results: [] as T[] }); }
  run() { return Promise.resolve({ success: true, meta: { changes: 1 } }); }
}
class MockDb {
  signatureValue = b64(signature);
  minimumVersion = '1.0.0';
  async first<T>(sql: string, values: unknown[]): Promise<T | null> {
    if (sql.includes('FROM device_credentials')) return values[0] === tokenHash ? ({ id: 'tab-1', space_id: 'M104', binding_revision: 2 } as T) : null;
    if (sql.includes('FROM devices d JOIN firmware_releases')) {
      if (values.at(-1) === 'wrong-model') return null;
      return ({ object_key: 'private/fw/2.0.0.bin', version: '2.0.0', hardware_model: 'board-1', sha256, signature: this.signatureValue, signature_algorithm: 'ed25519', signing_key_id: 'mac-ota-2026', byte_length: bytes.byteLength, minimum_version: this.minimumVersion, published_at: '2026-12-08T00:00:00Z' } as T);
    }
    return null;
  }
  prepare(sql: string) { return new Statement(sql, this); }
}
const db = new MockDb();
const env = { DB: db, OTA_PUBLIC_KEY: b64(publicKey), FIRMWARE: { async get(key: string) { return key === 'private/fw/2.0.0.bin' ? { async arrayBuffer() { return bytes.buffer; } } : null; } } };
const request = (url: string) => new Request(url, { headers: { authorization: `Bearer ${token}` } });

const manifest = await getFirmware({ request: request('https://mac.test/api/devices/me/firmware'), env });
assert.equal(manifest.status, 200);
assert.equal((await manifest.json() as { update_available: boolean; signature_algorithm: string }).signature_algorithm, 'ed25519');
const result = await downloadFirmware({ request: request('https://mac.test/api/devices/me/firmware/2.0.0'), env, params: { version: '2.0.0' } });
assert.equal(result.status, 200);
assert.equal(result.headers.get('x-firmware-sha256'), sha256);
assert.deepEqual(new Uint8Array(await result.arrayBuffer()), bytes);

db.minimumVersion = '1.1.0';
const metadataTamper = await downloadFirmware({ request: request('https://mac.test/api/devices/me/firmware/2.0.0'), env, params: { version: '2.0.0' } });
assert.equal(metadataTamper.status, 502);
db.minimumVersion = '1.0.0';
db.signatureValue = b64(new Uint8Array(64));
const invalidSignature = await downloadFirmware({ request: request('https://mac.test/api/devices/me/firmware/2.0.0'), env, params: { version: '2.0.0' } });
assert.equal(invalidSignature.status, 502);
const report = await postUpdateResult({ request: new Request('https://mac.test/api/devices/me/update-result', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ version: '2.0.0', result: 'installed' }) }), env });
assert.equal(report.status, 200);
console.log('M5 OTA API PASS: compatible signed release metadata, private download, SHA-256, Ed25519 metadata binding, metadata tamper rejection, and scoped update result report.');
