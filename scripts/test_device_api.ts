import assert from 'node:assert/strict';
import { hashCredentialForStorage } from '../functions/_shared/auth';
import { shanghaiDate, sha256Hex } from '../functions/_shared/deviceApi';
import { onRequestGet as getConfig } from '../functions/api/devices/me/config';
import { onRequestGet as getManifest } from '../functions/api/devices/me/manifest';
import { onRequestGet as getFrame } from '../functions/api/devices/me/frames/[revision]';

const token = 'mac-device-token-long-random-test-000000000000000000001';
const tokenHash = await hashCredentialForStorage(token);
const payload = new Uint8Array(48_000);
payload[0] = 0x80;
const digest = await sha256Hex(payload.buffer);
const profile = { id: 'mono1-800x480-test-v1', width: 800, height: 480, format: 'mono1', bit_order: 'msb_first', stride_bytes: 100, one_bit: 'black', orientation: 'landscape' };
const day = shanghaiDate();
const revisions = [`sha256:${'a'.repeat(64)}`, `sha256:${'b'.repeat(64)}`];

class Statement {
  values: unknown[] = [];
  constructor(private readonly sql: string, private readonly db: MockDb) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  async first<T>(): Promise<T | null> { return this.db.first<T>(this.sql, this.values); }
  async all<T>() { return { results: await this.db.all<T>(this.sql, this.values) }; }
  async run() { this.db.writes += 1; return { success: true, meta: { changes: 1 } }; }
}

class MockDb {
  writes = 0;
  constructor(public readonly bound = true) {}
  prepare(sql: string) { return new Statement(sql, this); }
  async first<T>(sql: string, values: unknown[]): Promise<T | null> {
    if (sql.includes('FROM device_credentials')) return values[0] === tokenHash ? ({ id: 'tab-01', space_id: this.bound ? 'M104' : null, binding_revision: this.bound ? 2 : null } as T) : null;
    if (sql.includes('SELECT d.id AS device_id')) return this.bound ? ({ device_id: 'tab-01', space_id: 'M104', binding_revision: 2, firmware_version: '0.1.0' } as T) : null;
    if (sql.includes('SELECT f.object_key')) return this.bound && values[1] === 'M104' ? ({ object_key: 'private/M104/frame.bin', byte_length: payload.byteLength, sha256: digest } as T) : null;
    if (sql.includes('SELECT 1 AS ok')) return this.bound ? ({ ok: 1 } as T) : null;
    return null;
  }
  async all<T>(sql: string, values: unknown[]): Promise<T[]> {
    if (!sql.includes('FROM device_frames f') || !this.bound || values[1] !== 'M104') return [];
    return [
      { local_date: day, effective_from: '00:00', effective_until: '12:00', frame_revision: revisions[0], schedule_revision: 'sha256:schedule', source_type: 'fixed', source_mode: 'production', data_state: 'valid', profile_json: JSON.stringify(profile), byte_length: payload.byteLength, sha256: digest, last_sync_at: '2026-12-08T00:00:00Z' },
      { local_date: day, effective_from: '12:00', effective_until: '24:00', frame_revision: revisions[1], schedule_revision: 'sha256:schedule', source_type: 'fixed', source_mode: 'production', data_state: 'valid', profile_json: JSON.stringify(profile), byte_length: payload.byteLength, sha256: digest, last_sync_at: '2026-12-08T00:00:00Z' },
    ] as T[];
  }
}

const env = { DB: new MockDb(), FRAMES: { async get(key: string) { return key === 'private/M104/frame.bin' ? { async arrayBuffer() { return payload.buffer; } } : null; } } };
const unauthenticated = new Request('https://mac.test/api/devices/me/config');
assert.equal((await getConfig({ request: unauthenticated, env })).status, 401);
assert.equal((await getManifest({ request: unauthenticated, env })).status, 401);

const authRequest = (url: string) => new Request(url, { headers: { authorization: `Bearer ${token}` } });
const config = await getConfig({ request: authRequest('https://mac.test/api/devices/me/config'), env });
assert.equal(config.status, 200);
assert.equal((await config.json() as { space_id: string }).space_id, 'M104');

const manifestResponse = await getManifest({ request: authRequest('https://mac.test/api/devices/me/manifest'), env });
assert.equal(manifestResponse.status, 200);
assert.equal(manifestResponse.headers.get('cache-control'), 'private, no-store, max-age=0');
const manifest = await manifestResponse.json() as { room_id: string; binding_revision: number; last_sync_at: string | null; frames: Array<{ path: string; sha256: string }>; next_sync_after_seconds: number };
assert.equal(manifest.room_id, 'M104');
assert.equal(manifest.binding_revision, 2);
assert.equal(manifest.last_sync_at, '2026-12-08T00:00:00Z');
assert.equal(manifest.frames.length, 2);
assert.ok(manifest.frames[0].path.startsWith('/api/devices/me/frames/'));
assert.equal(manifest.frames[0].sha256, digest);
assert.equal(manifest.next_sync_after_seconds, 3);

const frameResponse = await getFrame({ request: authRequest('https://mac.test/api/devices/me/frames/x'), env, params: { revision: revisions[0] } });
assert.equal(frameResponse.status, 200);
assert.equal(frameResponse.headers.get('content-length'), '48000');
assert.equal(frameResponse.headers.get('x-frame-sha256'), digest);
assert.equal((await frameResponse.arrayBuffer()).byteLength, 48_000);

const unbound = { ...env, DB: new MockDb(false) };
assert.equal((await getManifest({ request: authRequest('https://mac.test/api/devices/me/manifest'), env: unbound })).status, 401);
console.log('M2 device API PASS: unauthenticated denied, binding-scoped manifest/frame, no-store response, exact mono1 length and SHA-256.');
