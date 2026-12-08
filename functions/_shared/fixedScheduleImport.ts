import { fixedScheduleForDay, type FixedScheduleDocument } from '../../src/features/tab/calendar';
import type { DailyLesson } from '../../src/features/tab/display/model';
import type { AuthDatabase } from './auth';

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
  validFrom: string;
  validThrough: string;
  weekAnchor: string;
  anchorWeekPattern: 'odd' | 'even';
}

export interface StoredFixedScheduleSource {
  id: string;
  space_id: string;
  mode: 'demo' | 'production';
  data_state: FixedScheduleDocument['dataState'];
  valid_from: string | null;
  valid_through: string | null;
  week_anchor: string | null;
  anchor_week_pattern: 'odd' | 'even' | null;
}

export function fixedScheduleDocumentFromDatabase(input: {
  source: StoredFixedScheduleSource;
  rules: Array<{ id: string; source_record_id: string | null; weekday: number; week_pattern: 'every' | 'odd' | 'even'; starts_on: string; ends_on: string; starts_at: string; ends_at: string; title: string }>;
  exceptions: Array<{ id: string; source_record_id: string | null; rule_source_record_id: string | null; original_date: string; exception_type: 'cancel' | 'move' | 'replace' | 'add'; starts_at: string | null; ends_at: string | null; title: string | null; destination_space_id: string | null }>;
}): FixedScheduleDocument {
  const { source, rules, exceptions } = input;
  if (!source.valid_from || !source.valid_through || !source.week_anchor || !source.anchor_week_pattern) throw new Error('FIXED_SCHEDULE_ANCHOR_METADATA_MISSING');
  return {
    schemaVersion: 1,
    source: { type: 'fixed', mode: source.mode },
    timezone: 'Asia/Shanghai',
    validFrom: source.valid_from,
    validThrough: source.valid_through,
    weekAnchor: source.week_anchor,
    anchorWeekPattern: source.anchor_week_pattern,
    dataState: source.data_state,
    rules: rules.map((rule) => ({
      id: rule.source_record_id ?? rule.id,
      roomId: source.space_id,
      title: rule.title,
      weekday: rule.weekday + 1,
      startsOn: rule.starts_on,
      endsOn: rule.ends_on,
      start: rule.starts_at,
      end: rule.ends_at,
      weekPattern: rule.week_pattern,
    })),
    exceptions: exceptions.map((item) => ({
      id: item.source_record_id ?? item.id,
      roomId: source.space_id,
      date: item.original_date,
      type: item.exception_type,
      ...(item.rule_source_record_id ? { ruleId: item.rule_source_record_id } : {}),
      ...(item.starts_at ? { start: item.starts_at } : {}),
      ...(item.ends_at ? { end: item.ends_at } : {}),
      ...(item.title ? { title: item.title } : {}),
      ...(item.destination_space_id ? { destinationRoomId: item.destination_space_id } : {}),
    })),
  };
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
  if ((!document.rules.length && !document.exceptions.length) || document.rules.length > 300 || document.exceptions.length > 300) throw new Error('SCHEDULE_RECORD_LIMIT');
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
    rule_source_record_id: item.ruleId ?? null,
    original_date: item.date,
    exception_type: item.type,
    starts_at: item.start ?? null,
    ends_at: item.end ?? null,
    title: item.title ?? null,
    destination_space_id: item.destinationRoomId ?? null,
    reason: null,
  }));
  return {
    sourceId, sourceRevision: revision, importRevision, roomId, from, through, rules, exceptions, entries, affectedRooms,
    dataState: document.dataState, mode: document.source.mode, validFrom: document.validFrom, validThrough: document.validThrough,
    weekAnchor: document.weekAnchor, anchorWeekPattern: document.anchorWeekPattern,
  };
}

const dayStartUtc = (date: string) => new Date(`${date}T00:00:00+08:00`).toISOString();
const dayAfterUtc = (date: string) => new Date(Date.parse(`${date}T00:00:00+08:00`) + DAY_MS).toISOString();

/** Build the one shared atomic D1 write path used by initial imports and rolling materialization. */
export function fixedScheduleWriteStatements(db: AuthDatabase, plan: FixedScheduleImportPlan, actorId: string, now: string, options: {
  replaceDefinitions?: boolean;
  action?: 'schedule.fixed_import' | 'schedule.fixed_refresh';
  actorType?: 'user' | 'system';
} = {}) {
  const source = db.prepare(`
    INSERT INTO schedule_sources (id,space_id,type,mode,coverage_start,coverage_end,data_state,last_success_at,updated_at,valid_from,valid_through,week_anchor,anchor_week_pattern)
    VALUES (?,?,'fixed',?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(space_id) DO UPDATE SET type='fixed',mode=excluded.mode,coverage_start=excluded.coverage_start,
      coverage_end=excluded.coverage_end,data_state=excluded.data_state,last_success_at=excluded.last_success_at,updated_at=excluded.updated_at,
      valid_from=excluded.valid_from,valid_through=excluded.valid_through,week_anchor=excluded.week_anchor,anchor_week_pattern=excluded.anchor_week_pattern
  `).bind(plan.sourceId, plan.roomId, plan.mode, plan.from, plan.through, plan.dataState, now, now,
    plan.validFrom, plan.validThrough, plan.weekAnchor, plan.anchorWeekPattern);
  const clearExceptions = db.prepare('DELETE FROM schedule_exceptions WHERE source_id=? AND space_id=?').bind(plan.sourceId, plan.roomId);
  const clearRules = db.prepare('DELETE FROM schedule_rules WHERE source_id=? AND space_id=?').bind(plan.sourceId, plan.roomId);
  const rules = db.prepare(`
    INSERT INTO schedule_rules (id,space_id,source_id,source_record_id,weekday,week_pattern,starts_on,ends_on,starts_at,ends_at,title,status)
    SELECT json_extract(value,'$.id'),json_extract(value,'$.space_id'),json_extract(value,'$.source_id'),json_extract(value,'$.source_record_id'),
      json_extract(value,'$.weekday'),json_extract(value,'$.week_pattern'),json_extract(value,'$.starts_on'),json_extract(value,'$.ends_on'),
      json_extract(value,'$.starts_at'),json_extract(value,'$.ends_at'),json_extract(value,'$.title'),json_extract(value,'$.status')
    FROM json_each(?)
  `).bind(JSON.stringify(plan.rules));
  const exceptions = db.prepare(`
    INSERT INTO schedule_exceptions (id,space_id,source_id,source_record_id,original_date,exception_type,starts_at,ends_at,title,destination_space_id,reason,rule_source_record_id)
    SELECT json_extract(value,'$.id'),json_extract(value,'$.space_id'),json_extract(value,'$.source_id'),json_extract(value,'$.source_record_id'),
      json_extract(value,'$.original_date'),json_extract(value,'$.exception_type'),json_extract(value,'$.starts_at'),json_extract(value,'$.ends_at'),
      json_extract(value,'$.title'),json_extract(value,'$.destination_space_id'),json_extract(value,'$.reason'),json_extract(value,'$.rule_source_record_id')
    FROM json_each(?)
  `).bind(JSON.stringify(plan.exceptions));
  const supersede = db.prepare(`
    UPDATE calendar_entries SET status='superseded',updated_at=?
    WHERE source='fixed' AND source_id LIKE ? AND starts_at>=? AND starts_at<? AND status<>'superseded'
      AND NOT EXISTS (SELECT 1 FROM json_each(?) next WHERE json_extract(next.value,'$.source_id')=calendar_entries.source_id)
  `).bind(now, `${plan.sourceId}:%`, dayStartUtc(plan.from), dayAfterUtc(plan.through), JSON.stringify(plan.entries));
  const entries = db.prepare(`
    INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id,source_revision,blocks_booking,updated_at)
    SELECT json_extract(value,'$.id'),json_extract(value,'$.space_id'),json_extract(value,'$.type'),json_extract(value,'$.title'),
      json_extract(value,'$.starts_at'),json_extract(value,'$.ends_at'),json_extract(value,'$.status'),json_extract(value,'$.source'),
      json_extract(value,'$.source_id'),json_extract(value,'$.source_revision'),json_extract(value,'$.blocks_booking'),?
    FROM json_each(?) WHERE 1
    ON CONFLICT(space_id,source,source_id) DO UPDATE SET id=excluded.id,title=excluded.title,starts_at=excluded.starts_at,
      ends_at=excluded.ends_at,status=excluded.status,source_revision=excluded.source_revision,blocks_booking=excluded.blocks_booking,updated_at=excluded.updated_at
    WHERE calendar_entries.id<>excluded.id OR calendar_entries.title<>excluded.title OR calendar_entries.starts_at<>excluded.starts_at
      OR calendar_entries.ends_at<>excluded.ends_at OR calendar_entries.status<>excluded.status
      OR calendar_entries.source_revision IS NOT excluded.source_revision OR calendar_entries.blocks_booking<>excluded.blocks_booking
  `).bind(now, JSON.stringify(plan.entries));
  const audit = db.prepare(`
    INSERT INTO audit_logs (id,actor_type,actor_id,action,resource_type,resource_id,metadata_json)
    VALUES (?,?,?,?,'schedule_source',?,?)
  `).bind(`audit_${crypto.randomUUID()}`, options.actorType ?? 'user', actorId, options.action ?? 'schedule.fixed_import', plan.sourceId,
    JSON.stringify({ revision: plan.sourceRevision, from: plan.from, through: plan.through, entries: plan.entries.length }));
  const statements = [source];
  if (options.replaceDefinitions !== false) statements.push(clearExceptions, clearRules, rules, exceptions);
  statements.push(supersede, entries, audit);
  return statements;
}
