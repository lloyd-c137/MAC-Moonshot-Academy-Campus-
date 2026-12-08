import { buildSpaceSnapshot, type SpaceCalendarEntry, type SpaceScheduleSource } from '../../src/features/tab/spaceSnapshot';
import { frameRevision, type DeviceManifest } from '../../src/features/tab/device/manifest';
import { renderDisplaySvg } from '../../src/features/tab/display/render';
import { rasterizeDisplaySvg, mono1Sha256, type EpaperFontSet } from '../../src/features/tab/display/rasterize';
import { MONO1_800X480_F53 } from '../../src/features/tab/display/profiles';
import type { AuthDatabase } from './auth';
import { nextDate, sha256Hex, toEffectiveTime } from './deviceApi';

export const DEVICE_RENDERER_VERSION = 'tab-space-calendar-v2-qr';
const MAX_TIMELINE_BOUNDARIES = 130;

interface FrameInsert {
  id: string;
  spaceId: string;
  date: string;
  from: string;
  until: string;
  revision: string;
  scheduleRevision: string;
  source: SpaceScheduleSource;
  dataState: SpaceScheduleSource['data_state'];
  projectionRevision: string;
  profileJson: string;
  key: string;
  byteLength: number;
  sha256: string;
}

interface FrameStore {
  put(key: string, value: ArrayBuffer | ArrayBufferView, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
}

interface FrameDatabase extends AuthDatabase {
  batch(statements: Parameters<NonNullable<AuthDatabase['batch']>>[0]): ReturnType<NonNullable<AuthDatabase['batch']>>;
}

export interface FrameTimelineInput {
  db: FrameDatabase;
  store: FrameStore;
  loadFont: () => Promise<EpaperFontSet>;
  spaceId: string;
  spaceName: string;
  bookingUrl: string;
  date: string;
  source: SpaceScheduleSource;
  entries: SpaceCalendarEntry[];
}

export interface ProducedFrame {
  effective_from: string;
  effective_until: string;
  frame_revision: string;
  path: string;
  byte_length: number;
  sha256: string;
}

function shanghaiDateTime(date: string, time: string): Date {
  if (time === '24:00') return new Date(`${nextDate(date)}T00:00:00+08:00`);
  return new Date(`${date}T${time}:00+08:00`);
}

function toMinuteLabel(date: string, timestamp: number): string {
  if (timestamp >= Date.parse(`${nextDate(date)}T00:00:00+08:00`)) return '24:00';
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(timestamp);
  return `${parts.find((part) => part.type === 'hour')?.value ?? '00'}:${parts.find((part) => part.type === 'minute')?.value ?? '00'}`;
}

function dayBounds(date: string) {
  return { start: Date.parse(`${date}T00:00:00+08:00`), end: Date.parse(`${nextDate(date)}T00:00:00+08:00`) };
}

export async function deviceFrameProjectionRevision(input: Pick<FrameTimelineInput, 'spaceId' | 'date' | 'source' | 'entries' | 'bookingUrl'>): Promise<string> {
  const entries = input.entries.map((entry) => ({
    id: entry.id, type: entry.type, title: entry.title, starts_at: entry.starts_at, ends_at: entry.ends_at,
    status: entry.status, blocks_booking: entry.blocks_booking, visibility: entry.visibility ?? null,
    organizer_user_id: entry.organizer_user_id ?? null,
  })).sort((a, b) => a.id.localeCompare(b.id));
  const payload = JSON.stringify({ spaceId: input.spaceId, date: input.date, source: input.source, bookingUrl: input.bookingUrl, entries });
  return `sha256:${await sha256Hex(new TextEncoder().encode(payload).buffer)}`;
}

function completeTimeline(rows: Array<{ effective_from: string; effective_until: string }>, date: string): boolean {
  return rows.length > 0 && rows[0].effective_from === '00:00' && rows.at(-1)?.effective_until === '24:00' &&
    rows.every((row, index) => index === 0 || rows[index - 1].effective_until === row.effective_from) &&
    rows.every((row) => row.effective_from < row.effective_until) && Boolean(date);
}

/** Materialize the current shared Space Calendar into a private, complete mono1 day timeline. */
export async function ensureDeviceFrameTimeline(input: FrameTimelineInput): Promise<ProducedFrame[]> {
  const { start, end } = dayBounds(input.date);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end - start !== 86_400_000) throw new Error('FRAME_DATE_INVALID');
  const projectionRevision = await deviceFrameProjectionRevision(input);
  const profileJson = JSON.stringify(MONO1_800X480_F53);
  const cached = await input.db.prepare(`
    SELECT effective_from,effective_until,frame_revision,byte_length,sha256
    FROM device_frames
    WHERE space_id=? AND local_date=? AND projection_revision=? AND renderer_version=? AND profile_json=?
    ORDER BY effective_from
  `).bind(input.spaceId, input.date, projectionRevision, DEVICE_RENDERER_VERSION, profileJson).all<{ effective_from: string; effective_until: string; frame_revision: string; byte_length: number; sha256: string }>();
  if (completeTimeline(cached.results, input.date)) return cached.results.map((frame) => ({
    effective_from: toEffectiveTime(input.date, frame.effective_from),
    effective_until: toEffectiveTime(input.date, frame.effective_until),
    frame_revision: frame.frame_revision,
    byte_length: frame.byte_length,
    sha256: frame.sha256,
    path: `/api/devices/me/frames/${frame.frame_revision}`,
  }));

  const font = await input.loadFont();
  if (!font.family.trim() || font.buffers.length === 0) throw new Error('FRAME_FONT_UNAVAILABLE');
  const boundaries = new Set<number>([start, end]);
  // Cancelled courses remain visible as schedule exceptions; cancelled events
  // and bookings no longer affect the frame and must not leave stale boundaries.
  const boundaryEntries = input.entries.filter((entry) => entry.status !== 'cancelled' || entry.type === 'course');
  for (const entry of boundaryEntries) {
    for (const value of [entry.starts_at, entry.ends_at]) {
      const timestamp = Date.parse(value);
      if (!Number.isFinite(timestamp) || timestamp <= start || timestamp >= end) continue;
      // Device manifests have minute precision; round transitions forward so a frame never appears early.
      const minute = Math.ceil(timestamp / 60_000) * 60_000;
      if (minute > start && minute < end) boundaries.add(minute);
    }
  }
  const points = [...boundaries].sort((a, b) => a - b);
  if (points.length > MAX_TIMELINE_BOUNDARIES) throw new Error('FRAME_TIMELINE_TOO_COMPLEX');

  const output: Array<{ meta: FrameInsert; bytes: Uint8Array }> = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const from = toMinuteLabel(input.date, points[index]);
    const until = toMinuteLabel(input.date, points[index + 1]);
    const instant = new Date(points[index]);
    const snapshot = buildSpaceSnapshot({ spaceId: input.spaceId, spaceName: input.spaceName, now: instant, source: input.source, entries: input.entries });
    if (!snapshot.display || !snapshot.schedule) throw new Error('FRAME_SNAPSHOT_UNAVAILABLE');
    const display = { ...snapshot.display, bookingUrl: input.bookingUrl };
    const revision = await frameRevision(display, MONO1_800X480_F53, DEVICE_RENDERER_VERSION, toEffectiveTime(input.date, from));
    const bitmap = await rasterizeDisplaySvg(renderDisplaySvg(display, MONO1_800X480_F53), MONO1_800X480_F53, font);
    const digest = await mono1Sha256(bitmap);
    const key = `private/device-frames/${encodeURIComponent(input.spaceId)}/${input.date}/${revision.slice('sha256:'.length)}.mono1`;
    const rowId = `frame_${(await sha256Hex(new TextEncoder().encode(`${input.spaceId}:${input.date}:${revision}`).buffer)).slice(0, 40)}`;
    output.push({
      bytes: bitmap.data,
      meta: {
        id: rowId, spaceId: input.spaceId, date: input.date, from, until, revision,
        scheduleRevision: snapshot.schedule.scheduleRevision, source: input.source, dataState: snapshot.data_state,
        projectionRevision, profileJson, key, byteLength: bitmap.data.byteLength, sha256: digest,
      },
    });
  }

  for (const frame of output) await input.store.put(frame.meta.key, frame.bytes, { httpMetadata: { contentType: 'application/vnd.mac.mono1' } });
  for (let offset = 0; offset < output.length; offset += 40) {
    const statements = output.slice(offset, offset + 40).map(({ meta }) => input.db.prepare(`
      INSERT INTO device_frames (id,space_id,local_date,effective_from,effective_until,frame_revision,schedule_revision,source_type,source_mode,data_state,profile_json,object_key,byte_length,sha256,renderer_version,projection_revision)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(space_id,local_date,frame_revision) DO UPDATE SET
        effective_from=excluded.effective_from,effective_until=excluded.effective_until,schedule_revision=excluded.schedule_revision,
        source_type=excluded.source_type,source_mode=excluded.source_mode,data_state=excluded.data_state,
        profile_json=excluded.profile_json,object_key=excluded.object_key,byte_length=excluded.byte_length,
        sha256=excluded.sha256,renderer_version=excluded.renderer_version,projection_revision=excluded.projection_revision
    `).bind(
      meta.id, meta.spaceId, meta.date, meta.from, meta.until, meta.revision, meta.scheduleRevision,
      meta.source.type, meta.source.mode, meta.dataState, meta.profileJson, meta.key, meta.byteLength,
      meta.sha256, DEVICE_RENDERER_VERSION, meta.projectionRevision,
    ));
    await input.db.batch(statements);
  }

  return output.map(({ meta }) => ({
    effective_from: toEffectiveTime(input.date, meta.from),
    effective_until: toEffectiveTime(input.date, meta.until),
    frame_revision: meta.revision,
    path: `/api/devices/me/frames/${meta.revision}`,
    byte_length: meta.byteLength,
    sha256: meta.sha256,
  }));
}
