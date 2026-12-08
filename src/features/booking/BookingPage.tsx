import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CalendarDays, Clock3, LoaderCircle, MapPin, RefreshCw, XCircle } from 'lucide-react';
import { CAMPUS_SPACES } from '../../data/floorplanData';
import { bookingErrorMessage, shanghaiDateTimeInput, shanghaiDateTimeToIso } from './bookingFormat';

interface BookingRecord {
  id: string;
  status: 'confirmed' | 'conflict' | 'cancelled' | string;
  purpose: string | null;
  space_id: string;
  space_name: string;
  starts_at: string;
  ends_at: string;
}

type RequestState = { kind: 'idle' } | { kind: 'busy' } | { kind: 'error'; message: string } | { kind: 'success'; message: string };

function tomorrowAtNine(): string {
  const [today] = shanghaiDateTimeInput(new Date()).split('T');
  const [year, month, day] = today.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + 1, 1));
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T09:00`;
}

function formatRange(start: string, end: string): string {
  const format = (value: string) => new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(value));
  return `${format(start)}–${format(end)}`;
}

async function responseJson(response: Response): Promise<Record<string, unknown>> {
  const type = response.headers.get('content-type') ?? '';
  if (!type.includes('application/json')) throw new Error('预约 API 当前不可用；本地静态预览没有 Pages Functions。');
  const body = await response.json() as Record<string, unknown>;
  if (!response.ok) throw new Error(bookingErrorMessage(typeof body.error === 'string' ? body.error : 'NETWORK_ERROR'));
  return body;
}

export const BookingPage: React.FC = () => {
  const querySpace = new URLSearchParams(window.location.search).get('space') ?? '';
  const [spaceId, setSpaceId] = useState(() => CAMPUS_SPACES.some((space) => space.id === querySpace) ? querySpace : '');
  const [startsAt, setStartsAt] = useState(tomorrowAtNine);
  const [endsAt, setEndsAt] = useState(() => {
    const [date] = tomorrowAtNine().split('T');
    return `${date}T10:00`;
  });
  const [purpose, setPurpose] = useState('');
  const [request, setRequest] = useState<RequestState>({ kind: 'idle' });
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [listState, setListState] = useState<'loading' | 'ready' | 'unauthorized' | 'unavailable'>('loading');
  const [listNotice, setListNotice] = useState('');
  const idempotency = useRef<{ signature: string; key: string } | null>(null);

  const spaces = useMemo(() => [...CAMPUS_SPACES].sort((a, b) => a.id.localeCompare(b.id)), []);
  const selectedSpace = spaces.find((space) => space.id === spaceId);
  const startIso = shanghaiDateTimeToIso(startsAt);
  const endIso = shanghaiDateTimeToIso(endsAt);
  const invalidRange = !startIso || !endIso || Date.parse(startIso) >= Date.parse(endIso);

  const loadBookings = async () => {
    setListState('loading');
    try {
      const response = await fetch('/api/me/bookings', { credentials: 'same-origin', cache: 'no-store' });
      const body = await responseJson(response);
      setBookings(Array.isArray(body.bookings) ? body.bookings as BookingRecord[] : []);
      setListState('ready');
      setListNotice('');
    } catch (error) {
      const message = error instanceof Error ? error.message : '预约服务暂不可用。';
      setBookings([]);
      if (message.includes('已验证的校园账号')) {
        setListState('unauthorized');
      } else {
        setListState('unavailable');
        setListNotice(message);
      }
    }
  };

  useEffect(() => { void loadBookings(); }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedSpace || invalidRange || request.kind === 'busy') return;
    setRequest({ kind: 'busy' });
    try {
      const payload = { space_id: spaceId, starts_at: startIso!, ends_at: endIso!, ...(purpose.trim() ? { purpose: purpose.trim() } : {}) };
      const signature = JSON.stringify(payload);
      if (!idempotency.current || idempotency.current.signature !== signature) idempotency.current = { signature, key: crypto.randomUUID() };
      const response = await fetch('/api/bookings', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'idempotency-key': idempotency.current.key },
        body: JSON.stringify(payload),
      });
      const body = await responseJson(response);
      setRequest({ kind: 'success', message: body.idempotent_replay ? '已确认此前提交的预约。' : '预约已提交并写入空间日历。' });
      idempotency.current = null;
      setPurpose('');
      await loadBookings();
    } catch (error) {
      setRequest({ kind: 'error', message: error instanceof Error ? error.message : '预约请求失败，请稍后重试。' });
    }
  };

  const cancel = async (booking: BookingRecord) => {
    if (!window.confirm(`取消 ${booking.space_name} 的预约？`)) return;
    setRequest({ kind: 'busy' });
    try {
      await responseJson(await fetch(`/api/bookings/${encodeURIComponent(booking.id)}/cancel`, {
        method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{}',
      }));
      setRequest({ kind: 'success', message: '预约已取消，空间日历已同步。' });
      await loadBookings();
    } catch (error) {
      setRequest({ kind: 'error', message: error instanceof Error ? error.message : '取消失败，请稍后重试。' });
    }
  };

  return <main className="min-h-screen bg-[#f5f6f7] px-4 py-6 text-ink sm:px-6 sm:py-10">
    <div className="mx-auto max-w-3xl">
      <a href={spaceId ? `/?room=${encodeURIComponent(spaceId)}` : '/'} className="inline-flex items-center gap-2 rounded-full px-2 py-1 text-sm text-crater hover:text-ink">
        <ArrowLeft aria-hidden className="h-4 w-4" />返回校园地图
      </a>

      <header className="mt-6">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-crater">MAC · SHARED SPACE CALENDAR</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">空间预约</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-crater">预约与课程、活动共用同一空间日历；最终时段由服务端检查冲突、开放规则和课程数据。</p>
      </header>

      <section className="mt-7 rounded-3xl border border-ink/[0.08] bg-white p-5 shadow-sm sm:p-7">
        <h2 className="flex items-center gap-2 text-base font-semibold"><CalendarDays aria-hidden className="h-4 w-4 text-flare" />提交预约申请</h2>
        <form className="mt-5 space-y-4" onSubmit={submit}>
          <label className="block text-sm font-medium">空间
            <select value={spaceId} onChange={(e) => setSpaceId(e.target.value)} required className="mt-1.5 h-11 w-full rounded-xl border border-ink/15 bg-white px-3 text-sm outline-none focus:border-ink/50">
              <option value="">选择空间</option>
              {spaces.map((space) => <option key={space.id} value={space.id}>{space.id} · {space.name}</option>)}
            </select>
          </label>
          {selectedSpace && <p className="flex items-center gap-1.5 text-xs text-crater"><MapPin aria-hidden className="h-3.5 w-3.5" />{selectedSpace.name} · {selectedSpace.category === 'classroom' ? '教室' : '校园空间'} · 时间按 Asia/Shanghai</p>}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium">开始时间
              <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required className="mt-1.5 h-11 w-full rounded-xl border border-ink/15 bg-white px-3 text-sm outline-none focus:border-ink/50" />
            </label>
            <label className="block text-sm font-medium">结束时间
              <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} required className="mt-1.5 h-11 w-full rounded-xl border border-ink/15 bg-white px-3 text-sm outline-none focus:border-ink/50" />
            </label>
          </div>
          {invalidRange && <p className="text-xs text-alert">请选择有效的时间范围，结束时间必须晚于开始时间。</p>}
          <label className="block text-sm font-medium">用途（选填）
            <textarea value={purpose} maxLength={500} onChange={(e) => setPurpose(e.target.value)} rows={2} placeholder="简要说明使用目的" className="mt-1.5 w-full resize-y rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm outline-none focus:border-ink/50" />
          </label>
          <p className="flex items-start gap-2 rounded-xl bg-ink/[0.035] p-3 text-xs leading-5 text-crater"><Clock3 aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />提交后，服务器会再次核验空间预约规则、最新课表覆盖和并发占用。未开放或日历数据过期时不会创建预约。</p>
          {request.kind === 'error' && <p role="alert" className="text-sm text-alert">{request.message}</p>}
          {request.kind === 'success' && <p role="status" className="text-sm text-calm">{request.message}</p>}
          <button type="submit" disabled={!spaceId || invalidRange || request.kind === 'busy'} className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-flare text-sm font-semibold text-white hover:bg-ember disabled:cursor-not-allowed disabled:opacity-50">
            {request.kind === 'busy' ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : <CalendarDays aria-hidden className="h-4 w-4" />}
            {request.kind === 'busy' ? '正在与空间日历核对…' : '提交预约'}
          </button>
        </form>
      </section>

      <section className="mt-6 rounded-3xl border border-ink/[0.08] bg-white p-5 shadow-sm sm:p-7">
        <div className="flex items-center justify-between gap-3">
          <div><h2 className="text-base font-semibold">我的预约</h2><p className="mt-1 text-xs text-crater">仅显示当前已验证账号自己的记录。</p></div>
          <button onClick={() => void loadBookings()} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-ink/10 px-3 text-xs text-crater hover:text-ink"><RefreshCw aria-hidden className="h-3.5 w-3.5" />刷新</button>
        </div>
        {listState === 'loading' && <p className="mt-5 text-sm text-crater">正在读取个人预约…</p>}
        {listState === 'unauthorized' && <p className="mt-5 rounded-xl bg-ink/[0.035] p-3 text-sm leading-6 text-crater">登录服务尚未接入或当前没有有效校园账号。预约创建和个人记录都需要服务端验证身份；此页面不会提供匿名写入。</p>}
        {listState === 'unavailable' && <p role="status" className="mt-5 rounded-xl bg-ink/[0.035] p-3 text-sm leading-6 text-crater">{listNotice}</p>}
        {listState === 'ready' && bookings.length === 0 && <p className="mt-5 text-sm text-crater">目前没有预约记录。</p>}
        {listState === 'ready' && bookings.length > 0 && <ul className="mt-4 divide-y divide-ink/[0.08]">
          {bookings.map((booking) => <li key={booking.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="font-medium">{booking.space_id} · {booking.space_name}</p>
              <p className="mt-1 text-xs text-crater">{formatRange(booking.starts_at, booking.ends_at)}</p>
              {booking.purpose && <p className="mt-1 break-words text-xs text-crater">{booking.purpose}</p>}
              <span className={`mt-2 inline-flex rounded-full px-2 py-1 text-[10px] ${booking.status === 'confirmed' ? 'bg-calm/10 text-calm' : booking.status === 'cancelled' ? 'bg-ink/5 text-crater' : 'bg-flare/10 text-ember'}`}>
                {booking.status === 'confirmed' ? '已确认' : booking.status === 'cancelled' ? '已取消' : booking.status === 'conflict' ? '日历冲突，待处理' : booking.status}
              </span>
            </div>
            {booking.status !== 'cancelled' && Date.parse(booking.ends_at) > Date.now() && <button onClick={() => void cancel(booking)} disabled={request.kind === 'busy'} className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-ink/10 px-3 text-xs text-crater hover:border-alert/30 hover:text-alert disabled:opacity-50"><XCircle aria-hidden className="h-3.5 w-3.5" />取消预约</button>}
          </li>)}
        </ul>}
      </section>

      <p className="mx-auto mt-5 max-w-xl text-center text-[11px] leading-5 text-dust">空间计划仅表示系统日历状态，不代表现场感知。预约须经服务端身份、政策和冲突检查后才成立。</p>
    </div>
  </main>;
};
