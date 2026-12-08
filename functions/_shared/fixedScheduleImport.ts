import { fixedScheduleForDay, type FixedScheduleDocument } from '../../src/features/tab/calendar';
import type { DailyLesson } from '../../src/features/tab/display/model';

export interface MaterializedCourseEntry {
  id: string;
  space_id: string;
  type: 'course';
  title: string;
  starts_at: string;
  ends_at: string;
  status: 'active' | 'cancelled';
  source: 'fixed';
  source_id: string;
  source_revision: string;
  blocks_booking: 0 | 1;
}

export interface FixedScheduleImportPlan {
  sourceId: string;
  sourceRevision: string;
  importRevision: string;
  roomId: string;
  from: string;
  through: string;
  rules: Array<Record<string, string | number>>;
  exceptions: Array<Record<string, string | number | null>>;
  entries: MaterializedCourseEntry[];
  affectedRooms: string[];
  dataState: FixedScheduleDocument['dataState'];
  mode: 'demo' | 'production';
}

const DAY_MS = 86_400_000;
const isoDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
};
const addDays = (date: string, count: number) => new Date(Date.parse(`${date}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);
const toUtc = (date: string, time: string) => new Date(`${date}T${time}:00+08:00`).toISOString();

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function canonicalDocument(document: FixedScheduleDocument): string {
  const semantic = {
    schemaVersion: document.schemaVersion,
    source: document.source,
    timezone: document.timezone,
    validFrom: document.validFrom,
    validThrough: document.validThrough,
    weekAnchor: document.weekAnchor,
    anchorWeekPattern: document.anchorWeekPattern,
    rules: [...document.rules].sort((a, b) => a.id.localeCompare(b.id)),
    exceptions: [...document.exceptions].sort((a, b) => a.id.localeCompare(b.id)),
  };
  const stable = (value: unknown): unknown => Array.isArray(value) ? value.map(stable)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, entry]) => [key, stable(entry)]))
      : value;
  return JSON.stringify(stable(semantic));
}

function lessonEntry(roomId: string, date: string, lesson: DailyLesson, sourceId: string, revision: string): MaterializedCourseEntry {
  const movedOut = lesson.status === 'moved_out';
  const destination = lesson.movedToRoomId ? `（调至 ${lesson.movedToRoomId}）` : '';
  return {
    id: `calendar_${sourceId}_${roomId}_${lesson.id}`,
    space_id: roomId,
    type: 'course',
    title: `${lesson.title}${movedOut ? destination : ''}`,
    starts_at: toUtc(date, lesson.start),
    ends_at: toUtc(date, lesson.end),
    status: lesson.status === 'scheduled' ? 'active' : 'cancelled',
    source: 'fixed',
    source_id: `${sourceId}:${roomId}:${lesson.id}`,
    source_revision: revision,
    blocks_booking: lesson.status === 'scheduled' ? 1 : 0,
  };
}

/** Build one bounded, deterministic D1 import plan from the same fixed-rule expansion used by Web and TAB. */
export async function buildFixedScheduleImportPlan(input: {
  document: FixedScheduleDocument;
  roomId: string;
  from: string;
  days: number;
  sourceId?: string;
}): Promise<FixedScheduleImportPlan> {
  const { document, roomId, from, days } = input;
  if (!roomId || !isoDate(from) || !Number.isInteger(days) || days < 1 || days > 31) throw new Error('IMPORT_WINDOW_INVALID');
  if (document.source.type !== 'fixed' || document.timezone !== 'Asia/Shanghai') throw new Error('FIXED_SOURCE_REQUIRED');
  if (!['demo', 'production'].includes(document.source.mode)) throw new Error('SOURCE_MODE_INVALID');
  if (!document.rules.length || document.rules.length > 300 || document.exceptions.length > 300) throw new Error('SCHEDULE_RECORD_LIMIT');
  if (document.rules.some((rule) => rule.roomId !== roomId) || document.exceptions.some((item) => item.roomId !== roomId)) throw new Error('IMPORT_MUST_BE_SCOPED_TO_ONE_SOURCE_ROOM');
  const through = addDays(from, days - 1);
  if (from < document.validFrom || through > document.validThrough) throw new Error('IMPORT_WINDOW_OUTSIDE_SOURCE_COVERAGE');

  const sourceId = input.sourceId ?? `fixed:${roomId}`;
  const revision = await sha256(canonicalDocument(document));
  const importRevision = await sha256(JSON.stringify({ sourceRevision: revision, roomId, from, through: addDays(from, days - 1), dataState: document.dataState }));
  const affectedRooms = [...new Set([roomId, ...document.exceptions.flatMap((item) => item.destinationRoomId ? [item.destinationRoomId] : [])])].sort();
  const entries: MaterializedCourseEntry[] = [];
  for (let dayOffset = 0; dayOffset < days; dayOffset += 1) {
    const date = addDays(from, dayOffset);
    for (const affectedRoom of affectedRooms) {
      const schedule = fixedScheduleForDay(document, affectedRoom, date);
      for (const lesson of schedule.lessons) entries.push(lessonEntry(affectedRoom, date, lesson, sourceId, revision));
    }
  }
  if (entries.length > 500) throw new Error('MATERIALIZED_ENTRY_LIMIT');

  const rules = document.rules.map((rule) => ({
    id: `${sourceId}:${rule.id}`,
    space_id: roomId,
    source_id: sourceId,
    source_record_id: rule.id,
    weekday: rule.weekday - 1,
    week_pattern: rule.weekPattern ?? 'every',
    starts_on: rule.startsOn,
    ends_on: rule.endsOn,
    starts_at: rule.start,
    ends_at: rule.end,
    title: rule.title,
    status: 'scheduled',
  }));
  const exceptions = document.exceptions.map((item) => ({
    id: `${sourceId}:${item.id}`,
    space_id: roomId,
    source_id: sourceId,
    source_record_id: item.id,
    original_date: item.date,
    exception_type: item.type,
    starts_at: item.start ?? null,
    ends_at: item.end ?? null,
    title: item.title ?? null,
    destination_space_id: item.destinationRoomId ?? null,
    reason: null,
  }));
  return { sourceId, sourceRevision: revision, importRevision, roomId, from, through, rules, exceptions, entries, affectedRooms, dataState: document.dataState, mode: document.source.mode };
}
