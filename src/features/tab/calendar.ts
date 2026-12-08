import { createDailySchedule, type DailyLesson, type DailySchedule, type LessonStatus, type ScheduleDataState, type ScheduleSource } from './display/model';

export type WeekPattern = 'every' | 'odd' | 'even';
export type FixedExceptionType = 'cancel' | 'move' | 'replace' | 'add';

export interface FixedScheduleRule {
  id: string;
  roomId: string;
  title: string;
  weekday: number; // ISO weekday: Monday=1 ... Sunday=7.
  startsOn: string;
  endsOn: string;
  start: string;
  end: string;
  weekPattern?: WeekPattern;
}

export interface FixedScheduleException {
  id: string;
  roomId: string;
  date: string;
  type: FixedExceptionType;
  ruleId?: string;
  title?: string;
  start?: string;
  end?: string;
  destinationRoomId?: string;
}

export interface FixedScheduleDocument {
  schemaVersion: 1;
  source: Extract<ScheduleSource, { type: 'fixed' }>;
  timezone: 'Asia/Shanghai';
  validFrom: string;
  validThrough: string;
  weekAnchor: string; // Monday of a known odd/even teaching week.
  anchorWeekPattern: 'odd' | 'even';
  dataState: ScheduleDataState;
  fetchedAt?: string;
  validUntil?: string;
  rules: FixedScheduleRule[];
  exceptions: FixedScheduleException[];
}

export interface SeiueDayPayload {
  schemaVersion: 1;
  mode: 'demo' | 'production';
  roomId: string;
  date: string;
  timezone: 'Asia/Shanghai';
  dataState: ScheduleDataState;
  fetchedAt?: string;
  validUntil?: string;
  lessons: Array<{
    id: string;
    roomId: string;
    date: string;
    start: string;
    end: string;
    title: string;
    status: LessonStatus;
    movedToRoomId?: string;
    movedFromRoomId?: string;
  }>;
}

const validDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
};
const validTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const dateNumber = (value: string) => Date.parse(`${value}T00:00:00Z`);
const isoWeekday = (date: string) => new Date(dateNumber(date)).getUTCDay() || 7;

function dateWithin(date: string, from: string, through: string) {
  return date >= from && date <= through;
}

function sameTeachingWeekParity(date: string, anchor: string, anchorPattern: 'odd' | 'even', expected: 'odd' | 'even') {
  const days = Math.floor((dateNumber(date) - dateNumber(anchor)) / 86_400_000);
  const weekOffset = Math.floor(days / 7);
  const parity = (weekOffset % 2 + 2) % 2 === 0 ? anchorPattern : anchorPattern === 'odd' ? 'even' : 'odd';
  return parity === expected;
}

function validateRule(rule: FixedScheduleRule): string | null {
  if (!rule.id || !rule.roomId || !rule.title.trim()) return `Rule ${rule.id || '(missing ID)'} has no room or title.`;
  if (!validDate(rule.startsOn) || !validDate(rule.endsOn) || rule.startsOn > rule.endsOn) return `${rule.id}: invalid effective date range.`;
  if (!Number.isInteger(rule.weekday) || rule.weekday < 1 || rule.weekday > 7) return `${rule.id}: weekday must use ISO 1–7.`;
  if (!validTime(rule.start) || !validTime(rule.end) || rule.start >= rule.end) return `${rule.id}: invalid wall-time interval.`;
  if (rule.weekPattern && !['every', 'odd', 'even'].includes(rule.weekPattern)) return `${rule.id}: invalid week pattern.`;
  return null;
}

function validateException(exception: FixedScheduleException): string | null {
  if (!exception.id || !exception.roomId || !validDate(exception.date)) return `${exception.id || '(missing ID)'}: invalid exception identity/date.`;
  if (!['cancel', 'move', 'replace', 'add'].includes(exception.type)) return `${exception.id}: unsupported exception type.`;
  if (['cancel', 'move', 'replace'].includes(exception.type) && !exception.ruleId) return `${exception.id}: this exception must identify the recurring rule it changes.`;
  if ((exception.type === 'replace' || exception.type === 'add') && (!exception.title?.trim() || !exception.start || !exception.end || !validTime(exception.start) || !validTime(exception.end) || exception.start >= exception.end)) return `${exception.id}: replacement/addition requires a title and valid interval.`;
  if (exception.type === 'move' && !exception.destinationRoomId) return `${exception.id}: move requires a destination room.`;
  return null;
}

function occurrence(rule: FixedScheduleRule, date: string, status: LessonStatus = 'scheduled', title = rule.title, suffix = ''): DailyLesson {
  return {
    id: `${rule.id}:${date}${suffix}`,
    roomId: rule.roomId,
    date,
    start: rule.start,
    end: rule.end,
    title,
    status,
  };
}

/** Expand a fixed weekly rule set and date exceptions into the same DailySchedule used by Web and TAB. */
export function fixedScheduleForDay(document: FixedScheduleDocument, roomId: string, date: string): DailySchedule {
  if (document.schemaVersion !== 1 || document.timezone !== 'Asia/Shanghai' || !validDate(date) || !validDate(document.validFrom) || !validDate(document.validThrough) || document.validFrom > document.validThrough || !validDate(document.weekAnchor) || isoWeekday(document.weekAnchor) !== 1) {
    throw new Error('Invalid fixed schedule document or week anchor.');
  }
  for (const rule of document.rules) {
    const error = validateRule(rule);
    if (error) throw new Error(error);
  }
  if (new Set(document.rules.map((rule) => rule.id)).size !== document.rules.length) throw new Error('Fixed schedule rule IDs must be unique.');
  for (const exception of document.exceptions) {
    const error = validateException(exception);
    if (error) throw new Error(error);
    if (exception.ruleId) {
      const rule = document.rules.find((item) => item.id === exception.ruleId);
      if (!rule || rule.roomId !== exception.roomId || !dateWithin(exception.date, rule.startsOn, rule.endsOn)) throw new Error(`${exception.id}: referenced rule is missing, belongs to another room, or is out of date range.`);
      if (exception.type === 'move' && exception.destinationRoomId === exception.roomId) throw new Error(`${exception.id}: move destination must differ from the source room.`);
    }
  }
  if (new Set(document.exceptions.map((exception) => exception.id)).size !== document.exceptions.length) throw new Error('Fixed schedule exception IDs must be unique.');

  const inCoverage = dateWithin(date, document.validFrom, document.validThrough);
  const lessons: DailyLesson[] = [];
  if (inCoverage && document.dataState !== 'unavailable') {
    const exceptions = document.exceptions.filter((item) => item.date === date);
    const roomRules = document.rules.filter((rule) => rule.roomId === roomId && dateWithin(date, rule.startsOn, rule.endsOn) && isoWeekday(date) === rule.weekday &&
      (!rule.weekPattern || rule.weekPattern === 'every' || sameTeachingWeekParity(date, document.weekAnchor, document.anchorWeekPattern, rule.weekPattern)));

    for (const rule of roomRules) {
      const exception = exceptions.find((item) => item.roomId === roomId && item.ruleId === rule.id && ['cancel', 'move', 'replace'].includes(item.type));
      if (!exception) lessons.push(occurrence(rule, date));
      else if (exception.type === 'cancel') lessons.push(occurrence(rule, date, 'cancelled'));
      else if (exception.type === 'move') {
        lessons.push({ ...occurrence(rule, date, 'moved_out'), movedToRoomId: exception.destinationRoomId });
      } else if (exception.type === 'replace') {
        lessons.push(occurrence(rule, date, 'cancelled'));
        lessons.push({ id: exception.id, roomId, date, start: exception.start!, end: exception.end!, title: exception.title!, status: 'scheduled' });
      }
    }
    for (const exception of exceptions.filter((item) => item.roomId === roomId && item.type === 'add')) {
      lessons.push({ id: exception.id, roomId, date, start: exception.start!, end: exception.end!, title: exception.title!, status: 'scheduled' });
    }
    for (const exception of exceptions.filter((item) => item.type === 'move' && item.destinationRoomId === roomId)) {
      const rule = document.rules.find((item) => item.id === exception.ruleId && item.roomId === exception.roomId && dateWithin(date, item.startsOn, item.endsOn) && isoWeekday(date) === item.weekday &&
        (!item.weekPattern || item.weekPattern === 'every' || sameTeachingWeekParity(date, document.weekAnchor, document.anchorWeekPattern, item.weekPattern)));
      if (rule) lessons.push({ ...occurrence({ ...rule, roomId }, date, 'scheduled', rule.title, ':moved-in'), movedFromRoomId: rule.roomId });
    }
  }

  const usable = inCoverage && document.dataState !== 'unavailable';
  return createDailySchedule({
    roomId,
    date,
    timezone: document.timezone,
    source: document.source,
    dataState: usable ? document.dataState : 'unavailable',
    lessons,
    fetchedAt: document.fetchedAt,
    validUntil: document.validUntil,
    scopeStatus: usable ? 'in_scope' : 'unknown',
    unavailableReason: usable ? undefined : '固定课表在所选日期没有有效覆盖。',
  });
}

/** Map an already authorized/normalized SEIUE response into the shared day model; no claim of live API integration. */
export function seiueScheduleForDay(payload: SeiueDayPayload): DailySchedule {
  if (payload.schemaVersion !== 1 || payload.timezone !== 'Asia/Shanghai' || !validDate(payload.date) || !payload.roomId) throw new Error('Invalid normalized SEIUE day payload.');
  const ids = new Set<string>();
  const lessons = payload.lessons.map((lesson): DailyLesson => {
    if (lesson.roomId !== payload.roomId || lesson.date !== payload.date || !lesson.id || ids.has(lesson.id) || !validTime(lesson.start) || !validTime(lesson.end) || lesson.start >= lesson.end || !lesson.title.trim() || !['scheduled', 'cancelled', 'moved_out'].includes(lesson.status)) throw new Error(`Invalid SEIUE lesson record ${lesson.id || '(missing ID)'}.`);
    ids.add(lesson.id);
    return { ...lesson };
  });
  return createDailySchedule({
    roomId: payload.roomId,
    date: payload.date,
    timezone: payload.timezone,
    source: { type: 'seiue', mode: payload.mode },
    dataState: payload.dataState,
    lessons,
    fetchedAt: payload.fetchedAt,
    validUntil: payload.validUntil,
    scopeStatus: payload.dataState === 'unavailable' ? 'unknown' : 'in_scope',
    unavailableReason: payload.dataState === 'unavailable' ? '希悦来源尚不可用。' : undefined,
  });
}

/** Stable source-scoped key used by later idempotent sync/upsert code. */
export function calendarSourceKey(sourceType: ScheduleSource['type'], scope: string, sourceId: string): string {
  if (!scope.trim() || !sourceId.trim()) throw new Error('Calendar source scope and source ID are required.');
  return `${sourceType}:${scope}:${sourceId}`;
}

export function scheduleRuleErrors(document: FixedScheduleDocument): string[] {
  const errors = document.rules.map(validateRule).filter((item): item is string => item !== null);
  errors.push(...document.exceptions.map(validateException).filter((item): item is string => item !== null));
  return errors;
}
