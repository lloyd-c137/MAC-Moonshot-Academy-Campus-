import { createDailySchedule, displayViewModel, type DailyLesson, type DailySchedule, type DisplayViewModel, type ScheduleSource } from './display/model';

export type CalendarEntryKind = 'course' | 'event' | 'booking' | 'closure';
export type CalendarEntryState = 'active' | 'cancelled' | 'conflict' | 'superseded';

export interface SpaceCalendarEntry {
  id: string;
  space_id: string;
  type: CalendarEntryKind;
  title: string;
  starts_at: string;
  ends_at: string;
  status: CalendarEntryState;
  blocks_booking: number;
  visibility?: 'public' | 'campus' | 'private' | null;
  organizer_user_id?: string | null;
}

export interface SpaceScheduleSource {
  type: ScheduleSource['type'];
  mode: ScheduleSource['mode'];
  data_state: 'valid' | 'stale' | 'unavailable';
  coverage_start: string | null;
  coverage_end: string | null;
  last_success_at: string | null;
}

export interface SpaceSnapshot {
  schema_version: 1;
  space_id: string;
  space_name: string;
  date: string;
  timezone: 'Asia/Shanghai';
  snapshot_at: string;
  data_state: 'valid' | 'stale' | 'unavailable';
  schedule: DailySchedule | null;
  display: DisplayViewModel | null;
  current_activity: { id: string; title: string; starts_at: string; ends_at: string } | null;
  next_activity: { id: string; title: string; starts_at: string; ends_at: string } | null;
  availability: 'open' | 'occupied' | 'conflict' | 'unknown';
  active_booking_count: number;
  last_successful_sync: string | null;
}

function zonedDayAndTime(instant: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(instant);
  const get = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` };
}

function localTime(instant: string): { date: string; time: string } | null {
  const timestamp = Date.parse(instant);
  if (!Number.isFinite(timestamp)) return null;
  return zonedDayAndTime(new Date(timestamp));
}

function visibleActivity(entry: SpaceCalendarEntry, viewer: { userId?: string; admin?: boolean }): boolean {
  if (!entry.visibility || entry.visibility === 'public') return true;
  if (entry.visibility === 'campus') return Boolean(viewer.userId);
  return Boolean(viewer.admin || (viewer.userId && viewer.userId === entry.organizer_user_id));
}

export function buildSpaceSnapshot(input: {
  spaceId: string;
  spaceName: string;
  now: Date;
  source: SpaceScheduleSource | null;
  entries: SpaceCalendarEntry[];
  viewer?: { userId?: string; admin?: boolean };
}): SpaceSnapshot {
  const { date, time } = zonedDayAndTime(input.now);
  const source = input.source;
  const covered = Boolean(source?.coverage_start && source.coverage_end && date >= source.coverage_start && date <= source.coverage_end);
  const synced = Boolean(source?.last_success_at && Number.isFinite(Date.parse(source.last_success_at)));
  const dataState = !source || !covered || !synced ? 'unavailable' as const : source.data_state;
  const sourceValue = source ? { type: source.type, mode: source.mode } as const : null;
  const courseEntries = dataState === 'unavailable' ? [] : input.entries.filter((entry) => entry.type === 'course' && entry.status !== 'superseded');
  const lessons: DailyLesson[] = courseEntries.flatMap((entry) => {
    const start = localTime(entry.starts_at), end = localTime(entry.ends_at);
    if (!start || !end || start.date !== date || end.date !== date || start.time >= end.time) return [];
    return [{
      id: entry.id, roomId: input.spaceId, date, start: start.time, end: end.time,
      title: entry.title, status: entry.status === 'cancelled' ? 'cancelled' : 'scheduled',
    }];
  });
  const schedule = sourceValue ? createDailySchedule({
    roomId: input.spaceId,
    date,
    timezone: 'Asia/Shanghai',
    source: sourceValue,
    dataState,
    lessons,
    fetchedAt: source?.last_success_at ?? undefined,
    scopeStatus: dataState === 'unavailable' ? 'unknown' : 'in_scope',
    unavailableReason: dataState === 'unavailable' ? '当前空间课表没有有效覆盖或同步记录。' : undefined,
  }) : null;
  const scheduleDisplay = schedule ? displayViewModel(schedule, time) : null;
  const activeEntries = input.entries.filter((entry) => entry.status === 'active' && entry.blocks_booking === 1 && Date.parse(entry.starts_at) <= input.now.getTime() && input.now.getTime() < Date.parse(entry.ends_at));
  const visibleEvents = input.entries.filter((entry) => entry.type === 'event' && entry.status === 'active' && visibleActivity(entry, input.viewer ?? {}) && Number.isFinite(Date.parse(entry.starts_at)) && Number.isFinite(Date.parse(entry.ends_at)));
  const currentActivity = visibleEvents.find((entry) => Date.parse(entry.starts_at) <= input.now.getTime() && input.now.getTime() < Date.parse(entry.ends_at)) ?? null;
  const nextActivity = visibleEvents.filter((entry) => Date.parse(entry.starts_at) > input.now.getTime()).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0] ?? null;
  const conflicted = input.entries.some((entry) => (entry.status === 'conflict' && (entry.type === 'booking' || entry.type === 'event')) && Date.parse(entry.ends_at) > input.now.getTime());
  const trustedOccupancy = activeEntries.some((entry) => entry.type !== 'course' || dataState === 'valid');
  const availability: SpaceSnapshot['availability'] = conflicted ? 'conflict'
    : trustedOccupancy ? 'occupied'
      : dataState === 'valid' ? 'open' : 'unknown';
  const activity = (entry: SpaceCalendarEntry | null) => entry ? { id: entry.id, title: entry.title, starts_at: entry.starts_at, ends_at: entry.ends_at } : null;
  const displayActivity = (entry: SpaceCalendarEntry | null) => {
    if (!entry) return undefined;
    const start = localTime(entry.starts_at), end = localTime(entry.ends_at);
    if (!start || !end) return undefined;
    return { id: entry.id, title: entry.title, start: start.time, end: end.time };
  };
  const display = scheduleDisplay ? {
    ...scheduleDisplay,
    currentActivity: displayActivity(currentActivity),
    nextActivity: displayActivity(nextActivity),
    availability,
  } : null;
  return {
    schema_version: 1,
    space_id: input.spaceId,
    space_name: input.spaceName,
    date,
    timezone: 'Asia/Shanghai',
    snapshot_at: input.now.toISOString(),
    data_state: dataState,
    schedule,
    display,
    current_activity: activity(currentActivity),
    next_activity: activity(nextActivity),
    availability,
    active_booking_count: input.entries.filter((entry) => entry.type === 'booking' && entry.status === 'active' && Date.parse(entry.starts_at) <= input.now.getTime() && input.now.getTime() < Date.parse(entry.ends_at)).length,
    last_successful_sync: synced ? source?.last_success_at ?? null : null,
  };
}
