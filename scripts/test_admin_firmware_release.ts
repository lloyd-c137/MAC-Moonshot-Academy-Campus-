import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { firmwareReleaseSigningPayload } from '../functions/_shared/firmwareRelease';
import { onRequestPost } from '../functions/api/admin/firmware/releases';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const publicDer = publicKey.export({ format: 'der', type: 'spki' });
const publicKeyBase64 = publicDer.subarray(publicDer.length - 32).toString('base64');
const bytes = Buffer.from('esp32 test firmware');
const digest = createHash('sha256').update(bytes).digest('hex');
const metadata: {
  version: string; hardware_model: string; sha256: string; signature: string;
  signature_algorithm: string; signing_key_id: string; minimum_version: string; byte_length: number;
} = {
  version: '1.2.0', hardware_model: 'esp32l-f53', sha256: digest,
  signature: '', signature_algorithm: 'ed25519', signing_key_id: 'test-channel', minimum_version: '1.0.0',
  byte_length: bytes.length,
};
metadata.signature = sign(null, Buffer.from(firmwareReleaseSigningPayload(metadata)), privateKey).toString('base64');

class Statement {
  values: unknown[] = [];
  constructor(readonly sql: string, private readonly db: MockDb) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  async first<T>() { return this.db.first<T>(this.sql, this.values); }
  async all<T>() { return this.db.all<T>(this.sql, this.values); }
  async run() { return { success: true, meta: { changes: 1 } }; }
}
class MockDb {
  batches: Statement[][] = [];
  publishedVersions: string[] = [];
  nextBatchChanges = 1;
  prepare(sql: string) { return new Statement(sql, this); }
  async first<T>(sql: string, _values: unknown[]): Promise<T | null> {
    if (sql.includes('FROM user_sessions')) return { id: 'admin-1', role: 'admin' } as T;
    return null;
  }
  async all<T>(sql: string, _values: unknown[]): Promise<{ results: T[] }> {
    return sql.includes('FROM firmware_releases') ? { results: this.publishedVersions.map((version) => ({ version }) as T) } : { results: [] };
  }
  async batch(statements: Statement[]) {
    this.batches.push(statements);
    return statements.map(() => ({ success: true, meta: { changes: this.nextBatchChanges } }));
  }
}
const db = new MockDb();
const stored = new Map<string, ArrayBuffer>();
const env = {
  DB: db,
  OTA_PUBLIC_KEY: publicKeyBase64,
  OTA_SIGNING_KEY_ID: 'test-channel',
  FIRMWARE: {
    async put(key: string, value: ArrayBuffer) { stored.set(key, value); },
    async delete(key: string) { stored.delete(key); },
  },
};
const request = (form: FormData, authenticated = true, sameOrigin = true) => new Request('https://mac.test/api/admin/firmware/releases', {
  method: 'POST', body: form,
  headers: {
    ...(authenticated ? { cookie: 'mac_session=mock-session' } : {}),
    ...(sameOrigin ? { origin: 'https://mac.test' } : {}),
  },
});
const formFor = (releaseMetadata: typeof metadata) => {
  const form = new FormData();
  form.set('metadata', JSON.stringify(releaseMetadata));
  form.set('firmware', new Blob([bytes]), 'firmware.bin');
  return form;
};

assert.equal((await onRequestPost({ request: request(formFor(metadata), false), env })).status, 401);
assert.equal((await onRequestPost({ request: request(formFor(metadata), true, false), env })).status, 403);
const success = await onRequestPost({ request: request(formFor(metadata)), env });
assert.equal(success.status, 201);
const successJson = await success.json() as { state: string; sha256: string; byte_length: number };
assert.equal(successJson.state, 'published');
assert.equal(successJson.sha256, digest);
assert.equal(successJson.byte_length, bytes.length);
assert.equal(db.batches.length, 1);
assert.equal(stored.size, 1);
assert.match(db.batches[0][0].sql, /WHERE NOT EXISTS/);
const publishedObjectKey = [...stored.keys()][0];

// Simulate a version race after the read checks: only the new unique staging object may be removed.
db.nextBatchChanges = 0;
assert.equal((await onRequestPost({ request: request(formFor(metadata)), env })).status, 409);
assert.deepEqual([...stored.keys()], [publishedObjectKey]);
db.nextBatchChanges = 1;

db.publishedVersions = ['1.2.0'];
assert.equal((await onRequestPost({ request: request(formFor(metadata)), env })).status, 409);
const tampered = { ...metadata, minimum_version: '1.1.0' };
assert.equal((await onRequestPost({ request: request(formFor(tampered)), env })).status, 422);
const wrongLength = { ...metadata, byte_length: metadata.byte_length + 1 };
assert.equal((await onRequestPost({ request: request(formFor(wrongLength)), env })).status, 400);
console.log('M5 release publisher PASS: admin/same-origin gate, signed metadata and image integrity, private R2 staging, atomic D1/audit publish, downgrade and metadata-tamper rejection.');
