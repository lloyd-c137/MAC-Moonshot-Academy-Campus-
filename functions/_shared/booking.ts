export interface BookingRules {
  slot_minutes: number;
  min_duration_minutes: number;
  max_duration_minutes: number;
  max_advance_days: number;
  freshness_minutes: number;
}

export interface OpeningHours {
  mon?: Array<{ start: string; end: string }>;
  tue?: Array<{ start: string; end: string }>;
  wed?: Array<{ start: string; end: string }>;
  thu?: Array<{ start: string; end: string }>;
  fri?: Array<{ start: string; end: string }>;
  sat?: Array<{ start: string; end: string }>;
  sun?: Array<{ start: string; end: string }>;
}

export interface BookingPolicyRow {
  bookable: number;
  opening_hours_json: string | null;
  booking_rules_json: string | null;
  data_state: 'valid' | 'stale' | 'unavailable' | null;
  coverage_start: string | null;
  coverage_end: string | null;
  last_success_at: string | null;
}

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const validTime = (value: string, allowEndOfDay = false) => (allowEndOfDay && value === '24:00') || /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

function parsePolicy(row: BookingPolicyRow): { rules: BookingRules; hours: OpeningHours } | null {
  if (!row.bookable || !row.opening_hours_json || !row.booking_rules_json || row.data_state !== 'valid' || !row.coverage_start || !row.coverage_end || !row.last_success_at) return null;
  try {
    const rules = JSON.parse(row.booking_rules_json) as BookingRules;
    const hours = JSON.parse(row.opening_hours_json) as OpeningHours;
    if (![rules.slot_minutes, rules.min_duration_minutes, rules.max_duration_minutes, rules.max_advance_days, rules.freshness_minutes].every(Number.isInteger) ||
        rules.slot_minutes < 1 || rules.min_duration_minutes < rules.slot_minutes || rules.max_duration_minutes < rules.min_duration_minutes || rules.max_advance_days < 0 || rules.freshness_minutes < 1) return null;
    for (const [day, intervals] of Object.entries(hours)) {
      if (!WEEKDAYS.includes(day) || !Array.isArray(intervals) || intervals.some((interval) => !validTime(interval.start) || !validTime(interval.end, true) || interval.start >= interval.end)) return null;
    }
    return { rules, hours };
  } catch { return null; }
}

function localParts(timestamp: string) {
  const values = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(timestamp));
  const get = (type: string) => values.find((part) => part.type === type)?.value ?? '';
  const weekday = get('weekday').slice(0, 3).toLowerCase();
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  const time = `${get('hour')}:${get('minute')}`;
  return { date, weekday, time, minuteOfDay: Number(get('hour')) * 60 + Number(get('minute')), second: Number(get('second')) };
}

export function validateBookingRequest(input: {
  startsAt: string;
  endsAt: string;
  policy: BookingPolicyRow;
  now?: Date;
}): string | null {
  const { startsAt, endsAt, policy, now = new Date() } = input;
  const startEpoch = Date.parse(startsAt), endEpoch = Date.parse(endsAt);
  if (!Number.isFinite(startEpoch) || !Number.isFinite(endEpoch) || startEpoch <= now.getTime() || endEpoch <= startEpoch) return 'INVALID_TIME_RANGE';
  const parsed = parsePolicy(policy);
  if (!parsed) return 'BOOKING_NOT_CONFIGURED_OR_CALENDAR_UNAVAILABLE';
  const start = localParts(startsAt), end = localParts(endsAt);
  if (start.second !== 0 || end.second !== 0 || start.date !== end.date) return 'BOOKING_MUST_FIT_ONE_LOCAL_DAY';
  if (start.date < policy.coverage_start! || end.date > policy.coverage_end!) return 'SCHEDULE_COVERAGE_INCOMPLETE';
  const freshnessAt = Date.parse(policy.last_success_at!);
  if (!Number.isFinite(freshnessAt) || freshnessAt > now.getTime() + 60_000 || now.getTime() - freshnessAt > parsed.rules.freshness_minutes * 60_000) return 'SCHEDULE_STALE';
  const duration = (endEpoch - startEpoch) / 60_000;
  if (duration < parsed.rules.min_duration_minutes || duration > parsed.rules.max_duration_minutes || duration % parsed.rules.slot_minutes !== 0 || start.minuteOfDay % parsed.rules.slot_minutes !== 0) return 'INVALID_BOOKING_DURATION_OR_SLOT';
  const daysAhead = Math.floor((Date.parse(`${start.date}T00:00:00Z`) - Date.parse(`${localParts(now.toISOString()).date}T00:00:00Z`)) / 86_400_000);
  if (daysAhead < 0 || daysAhead > parsed.rules.max_advance_days) return 'OUTSIDE_BOOKING_WINDOW';
  const interval = parsed.hours[start.weekday as keyof OpeningHours]?.find(({ start: open, end: close }) => start.time >= open && end.time <= close);
  if (!interval) return 'SPACE_CLOSED';
  return null;
}
