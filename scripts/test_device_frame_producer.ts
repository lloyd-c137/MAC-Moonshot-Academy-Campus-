import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { deviceFrameProjectionRevision, ensureDeviceFrameTimeline } from '../functions/_shared/deviceFrameProducer';
import type { SpaceCalendarEntry, SpaceScheduleSource } from '../src/features/tab/spaceSnapshot';

const fontPath = process.argv[2];
if (!fontPath) throw new Error('Pass a local CJK font path for the Worker-compatible rendering test.');
const fontBytes = new Uint8Array(await readFile(fontPath));
const date = '2026-12-08';
const source: SpaceScheduleSource = {
  type: 'fixed', mode: 'production', data_state: 'valid', coverage_start: date,
  coverage_end: date, last_success_at: '2026-12-08T00:00:00.000Z',
};
const entries: SpaceCalendarEntry[] = [
  { id: 'course-1', space_id: 'M104', type: 'course', title: '数学课', starts_at: `${date}T09:00:00+08:00`, ends_at: `${date}T10:00:00+08:00`, status: 'active', blocks_booking: 1 },
  { id: 'event-1', space_id: 'M104', type: 'event', title: '开放工作坊', starts_at: `${date}T10:00:00+08:00`, ends_at: `${date}T11:00:00+08:00`, status: 'active', blocks_booking: 1, visibility: 'public' },
  { id: 'course-2', space_id: 'M104', type: 'course', title: '英语课', starts_at: `${date}T14:00:00+08:00`, ends_at: `${date}T15:00:00+08:00`, status: 'active', blocks_booking: 1 },
];

class MockStatement {
  values: unknown[] = [];
  constructor(readonly sql: string, private readonly db: MockDb) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  all<T>() { return this.db.all<T>(this.sql, this.values); }
}

class MockDb {
  rows: Array<Record<string, unknown>> = [];
  prepare(sql: string) { return new MockStatement(sql, this); }
  async all<T>(sql: string, values: unknown[]) {
    if (!sql.includes('FROM device_frames')) return { results: [] as T[] };
    const results = this.rows.filter((row) => row.space_id === values[0] && row.local_date === values[1] && row.projection_revision === values[2] && row.renderer_version === values[3] && row.profile_json === values[4])
      .map((row) => ({ effective_from: row.effective_from, effective_until: row.effective_until, frame_revision: row.frame_revision, byte_length: row.byte_length, sha256: row.sha256 }));
    return { results: results as T[] };
  }
  async batch(statements: MockStatement[]) {
    for (const statement of statements) {
      assert.match(statement.sql, /INSERT INTO device_frames/);
      const [id, space_id, local_date, effective_from, effective_until, frame_revision, schedule_revision, source_type, source_mode, data_state, profile_json, object_key, byte_length, sha256, renderer_version, projection_revision] = statement.values;
      const row = { id, space_id, local_date, effective_from, effective_until, frame_revision, schedule_revision, source_type, source_mode, data_state, profile_json, object_key, byte_length, sha256, renderer_version, projection_revision };
      const priorIndex = this.rows.findIndex((prior) => prior.space_id === space_id && prior.local_date === local_date && prior.frame_revision === frame_revision);
      if (priorIndex >= 0) this.rows[priorIndex] = row;
      else this.rows.push(row);
    }
    return [];
  }
}

const db = new MockDb();
const objects = new Map<string, Uint8Array>();
let putCount = 0;
let fontLoads = 0;
const store = { async put(key: string, bytes: ArrayBuffer | ArrayBufferView) { putCount += 1; objects.set(key, new Uint8Array(bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))); } };
const input = {
  db: db as unknown as Parameters<typeof ensureDeviceFrameTimeline>[0]['db'],
  store,
  loadFont: async () => { fontLoads += 1; return { buffers: [fontBytes], family: 'Hiragino Sans GB' }; },
  spaceId: 'M104', spaceName: '小小空间', date, source, entries,
  bookingUrl: 'https://mac.moonshotacademy.space/booking?space=M104',
};
const projectionBefore = await deviceFrameProjectionRevision(input);

const frames = await ensureDeviceFrameTimeline(input);
assert.equal(frames.length, 6, 'all course and event state boundaries should split the day');
assert.equal(frames[0].effective_from, `${date}T00:00:00+08:00`);
assert.equal(frames.at(-1)?.effective_until, '2026-12-09T00:00:00+08:00');
assert.ok(frames.every((frame) => frame.path === `/api/devices/me/frames/${frame.frame_revision}`), 'route revision colon must remain a literal path character');
assert.ok(frames.every((frame, index) => index === 0 || frames[index - 1].effective_until === frame.effective_from), 'frame windows must be contiguous');
assert.ok(frames.every((frame) => frame.byte_length === 48_000 && objects.has(`private/device-frames/M104/${date}/${frame.frame_revision.slice(7)}.mono1`)));
assert.ok(frames.some((frame) => frame.sha256 !== frames[0].sha256), 'state changes must change rendered content');
assert.equal(db.rows.length, frames.length);
const originalPutCount = putCount;

const cached = await ensureDeviceFrameTimeline(input);
assert.deepEqual(cached, frames);
assert.equal(putCount, originalPutCount, 'a matching frame timeline should not redraw or upload on every poll');
assert.equal(fontLoads, 1, 'cached timeline should not fetch the font again');

const changedEntries = entries.map((entry) => entry.id === 'event-1' ? { ...entry, title: '开放创作工作坊' } : entry);
const projectionAfter = await deviceFrameProjectionRevision({ ...input, entries: changedEntries });
assert.notEqual(projectionAfter, projectionBefore, 'display-affecting calendar edits must invalidate the projection cache');
const changedBookingUrl = await deviceFrameProjectionRevision({ ...input, bookingUrl: 'https://mac.moonshotacademy.space/booking?space=M105' });
assert.notEqual(changedBookingUrl, projectionBefore, 'room booking QR changes must invalidate the cached frame timeline');
const changed = await ensureDeviceFrameTimeline({ ...input, entries: changedEntries });
assert.notEqual(changed[2].frame_revision, frames[2].frame_revision, 'a changed active event must produce a new visible frame');
assert.equal(db.rows.length, frames.length + 1, 'unchanged frame revisions should remain deduplicated');
const cancelledEntries = entries.map((entry) => entry.id === 'event-1' ? { ...entry, status: 'cancelled' as const } : entry);
const cancelled = await ensureDeviceFrameTimeline({ ...input, entries: cancelledEntries });
assert.ok(!cancelled.some((frame) => frame.effective_from === `${date}T11:00:00+08:00`), 'cancelled events must not leave stale frame boundaries');
console.log(`M2 frame producer PASS: ${frames.length}-frame full-day timeline, mono1 integrity, cache reuse, event invalidation, and cancelled-event cleanup.`);
