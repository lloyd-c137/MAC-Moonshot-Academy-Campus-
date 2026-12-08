/** `datetime-local` values are interpreted as campus wall time, independent of browser timezone. */
export function shanghaiDateTimeToIso(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match;
  const y = Number(year), mo = Number(month), d = Number(day), h = Number(hour), min = Number(minute);
  const localAsUtc = Date.UTC(y, mo - 1, d, h, min);
  const parsed = new Date(localAsUtc);
  if (parsed.getUTCFullYear() !== y || parsed.getUTCMonth() !== mo - 1 || parsed.getUTCDate() !== d || h > 23 || min > 59) return null;
  return new Date(localAsUtc - 8 * 60 * 60 * 1000).toISOString();
}

export function shanghaiDateTimeInput(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '00';
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}

export function bookingErrorMessage(code: string): string {
  const messages: Record<string, string> = {
    VERIFIED_MEMBER_AUTH_REQUIRED: '预约需要已验证的校园账号。当前尚未配置登录服务，请稍后再试。',
    BOOKING_NOT_CONFIGURED_OR_CALENDAR_UNAVAILABLE: '此空间尚未开放预约，或空间日历尚未准备好。',
    SCHEDULE_COVERAGE_INCOMPLETE: '该时段的课程日历覆盖不完整，暂不能确认预约。',
    SCHEDULE_STALE: '空间日历数据已过期，暂不能确认预约。',
    SPACE_TIME_CONFLICT: '该时段已被课程、活动或其他预约占用，请换一个时间。',
    SPACE_NOT_FOUND: '找不到这个空间。',
    BOOKING_OWNER_REQUIRED: '只能取消你本人创建的预约。',
    BOOKING_ALREADY_ENDED: '已结束的预约不能取消。',
    BOOKING_NOT_FOUND: '找不到这条预约记录。',
    BOOKING_SERVICE_UNAVAILABLE: '预约服务暂时不可用，请稍后重试。',
  };
  return messages[code] ?? `预约请求未完成（${code || 'NETWORK_ERROR'}）。请检查网络后重试。`;
}
