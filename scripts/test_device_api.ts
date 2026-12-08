import assert from 'node:assert/strict';
import { hashCredentialForStorage } from '../functions/_shared/auth';
import { shanghaiDate, sha256Hex } from '../functions/_shared/deviceApi';
import { MONO1_800X480_F53 } from '../src/features/tab/display/profiles';
import { onRequestGet as getConfig } from '../functions/api/devices/me/config';
import { onRequestGet as getManifest } from '../functions/api/devices/me/manifest';
import { onRequestGet as getFrame } from '../functions/api/devices/me/frames/[revision]';

const token = 'mac-device-token-long-random-test-000000000000000000001';
const tokenHash = await hashCredentialForStorage(token);
const payload = new Uint8Array(48_000);
payload[0] = 0x80;
const digest = await sha256Hex(payload.buffer);
const day = shanghaiDate();
const revisions = [`sha256:${'a'.repeat(64)}`, `sha256:${'b'.repeat(64)}`];
const source = { type: 'fixed' as const, mode: 'production' as const, data_state: 'valid' as const, coverage_start: day, coverage_end: day, last_success_at: '2026-12-08T00:00:00Z' };
const profileJson = JSON.stringify(MONO1_800X480_F53);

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
    if (sql.includes('SELECT s.id,s.name FROM spaces')) return this.bound ? ({ id: 'M104', name: '小小空间' } as T) : null;
    if (sql.includes('FROM schedule_sources')) return this.bound ? source as T : null;
    if (sql.includes('SELECT schedule_revision,source_type')) return this.bound ? ({ schedule_revision: 'fnv1a64:schedule', source_type: 'fixed', source_mode: 'production', data_state: 'valid', profile_json: profileJson } as T) : null;
    if (sql.includes('SELECT f.object_key')) return this.bound && values[1] === 'M104' ? ({ object_key: 'private/M104/frame.bin', byte_length: payload.byteLength, sha256: digest } as T) : null;
    if (sql.includes('SELECT 1 AS ok')) return this.bound ? ({ ok: 1 } as T) : null;
    return null;
  }
  async all<T>(sql: string, values: unknown[]): Promise<T[]> {
    if (sql.includes('FROM calendar_entries')) return [];
    if (sql.includes('projection_revision') && this.bound) return [
      { effective_from: '00:00', effective_until: '12:00', frame_revision: revisions[0], byte_length: payload.byteLength, sha256: digest },
      { effective_from: '12:00', effective_until: '24:00', frame_revision: revisions[1], byte_length: payload.byteLength, sha256: digest },
    ] as T[];
    if (!sql.includes('FROM device_frames f') || !this.bound || values[1] !== 'M104') return [];
    return [
      { local_date: day, effective_from: '00:00', effective_until: '12:00', frame_revision: revisions[0], schedule_revision: 'fnv1a64:schedule', source_type: 'fixed', source_mode: 'production', data_state: 'valid', profile_json: profileJson, byte_length: payload.byteLength, sha256: digest, last_sync_at: '2026-12-08T00:00:00Z' },
      { local_date: day, effective_from: '12:00', effective_until: '24:00', frame_revision: revisions[1], schedule_revision: 'fnv1a64:schedule', source_type: 'fixed', source_mode: 'production', data_state: 'valid', profile_json: profileJson, byte_length: payload.byteLength, sha256: digest, last_sync_at: '2026-12-08T00:00:00Z' },
    ] as T[];
  }
  async batch() { return []; }
}

const env = {
  DB: new MockDb(),
  FRAMES: {
    async get(key: string) { return key === 'private/M104/frame.bin' ? { async arrayBuffer() { return payload.buffer; } } : null; },
    async put() { return {}; },
  },
  DISPLAY_FONT_OBJECT_KEY: 'private/fonts/cjk.ttf',
  DISPLAY_FONT_FAMILY: 'Test CJK',
};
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
const manifest = await manifestResponse.json() as { room_id: string; binding_revision: number; last_sync_at: string | null; display_profile: { id: string; stride_bytes: number }; frames: Array<{ path: string; sha256: string }>; next_sync_after_seconds: number };
assert.equal(manifest.room_id, 'M104');
assert.equal(manifest.binding_revision, 2);
assert.equal(manifest.last_sync_at, '2026-12-08T00:00:00Z');
assert.equal(manifest.frames.length, 2);
assert.equal(manifest.display_profile?.id, MONO1_800X480_F53.id);
assert.equal(manifest.display_profile?.stride_bytes, 100);
assert.ok(manifest.frames[0].path.startsWith('/api/devices/me/frames/'));
assert.equal(manifest.frames[0].path, `/api/devices/me/frames/${revisions[0]}`);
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
