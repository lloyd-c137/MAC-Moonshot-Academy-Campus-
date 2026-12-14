import React, { useEffect, useState } from 'react';
import { CalendarDays, Clock3 } from 'lucide-react';
import type { SpaceSnapshot } from './spaceSnapshot';

type LoadState = { kind: 'loading' } | { kind: 'unavailable' } | { kind: 'ready'; snapshot: SpaceSnapshot };

const availabilityLabel: Record<SpaceSnapshot['availability'], string> = {
  open: '课表中暂无占用',
  occupied: '当前有计划占用',
  conflict: '空间日历存在冲突',
  unknown: '空间状态未知',
};

const scheduleStateLabel: Record<NonNullable<SpaceSnapshot['display']>['state'], string> = {
  before: '今日课程尚未开始',
  in_class: '当前课程进行中',
  between: '课间',
  finished: '今日课程已结束',
  no_classes: '今日无课程记录',
  conflict: '课表有时间冲突',
  out_of_scope: '此空间不在课表范围',
  unavailable: '课程数据不可用',
  stale: '课程数据已过期',
};

function formatTime(value: string): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return '';
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(timestamp);
}

function formatSyncTime(value: string | null): string | null {
  if (!value) return null;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return null;
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).format(timestamp);
}

export const RoomScheduleSection: React.FC<{ roomId: string }> = ({ roomId }) => {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });

  useEffect(() => {
    let disposed = false;
    let activeRequest: AbortController | null = null;
    const refresh = async () => {
      activeRequest?.abort();
      const controller = new AbortController();
      activeRequest = controller;
      try {
        const response = await fetch(`/api/spaces/${encodeURIComponent(roomId)}/snapshot`, {
          credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        });
        if (!response.ok) throw new Error('snapshot unavailable');
        const snapshot = await response.json() as SpaceSnapshot;
        if (!disposed) setState({ kind: 'ready', snapshot });
      } catch {
        if (!disposed && !controller.signal.aborted) setState({ kind: 'unavailable' });
      }
    };
    setState({ kind: 'loading' });
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    return () => {
      disposed = true;
      activeRequest?.abort();
      window.clearInterval(timer);
    };
  }, [roomId]);

  if (!/^[AMS]\d{3}(?:-\d+)?$/.test(roomId)) return null;
  const snapshot = state.kind === 'ready' ? state.snapshot : null;
  const display = snapshot?.display;
  const lessons = snapshot?.schedule?.lessons ?? [];
  const syncTime = formatSyncTime(snapshot?.last_successful_sync ?? null);

  return (
    <section aria-labelledby="room-schedule-title" className="mt-7 rounded-2xl border border-ink/[0.08] bg-ink/[0.018] p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id="room-schedule-title" className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
            <CalendarDays aria-hidden className="h-4 w-4 text-crater" />今日课程与空间状态
          </h3>
          {snapshot && <p className="mt-1 text-[11px] text-crater">{snapshot.date} · Asia/Shanghai</p>}
        </div>
        {snapshot && <span className={`rounded-full px-2.5 py-1 text-[10px] ${snapshot.data_state === 'valid' ? 'bg-calm/10 text-calm' : 'bg-flare/10 text-ember'}`}>
          {snapshot.data_state === 'valid' ? (snapshot.schedule?.source.mode === 'demo' ? '模拟来源' : '已同步课表') : snapshot.data_state === 'stale' ? '数据过期' : '数据不可用'}
        </span>}
      </div>

      {state.kind === 'loading' && <p className="mt-4 text-[12px] text-crater">正在读取空间日历…</p>}
      {state.kind === 'unavailable' && <p className="mt-4 text-[12px] text-crater">空间日历暂不可用；当前课程和占用状态未知。</p>}
      {snapshot && (
        <>
          <div className="mt-4 flex items-start gap-2 border-l-2 border-calm pl-3">
            <Clock3 aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-calm" />
            <div className="min-w-0">
              <p className="text-[12px] font-semibold text-ink">
                {display ? scheduleStateLabel[display.state] : availabilityLabel[snapshot.availability]}
              </p>
              {snapshot.availability !== 'unknown' && <p className="mt-1 text-[11px] text-crater">{availabilityLabel[snapshot.availability]}</p>}
              {snapshot.current_activity && <p className="mt-1 text-[12px] text-ink-soft">计划活动：{snapshot.current_activity.title} · {formatTime(snapshot.current_activity.starts_at)}–{formatTime(snapshot.current_activity.ends_at)}</p>}
              {snapshot.next_activity && <p className="mt-1 text-[11px] text-crater">下一项活动：{snapshot.next_activity.title} · {formatTime(snapshot.next_activity.starts_at)}</p>}
              {snapshot.active_booking_count > 0 && <p className="mt-1 text-[11px] text-crater">当前有 {snapshot.active_booking_count} 项预约；不公开预约人信息。</p>}
            </div>
          </div>

          {display?.message && <p role="status" className="mt-3 text-[11px] text-ember">{display.message}</p>}
          {lessons.length > 0 ? <ol className="mt-4 divide-y divide-ink/[0.07]">
            {display?.rows.map((row) => {
              const lesson = lessons.find((item) => item.id === row.id);
              if (!lesson) return null;
              const current = row.emphasis === 'current';
              const note = lesson.status === 'cancelled' ? '已取消' : lesson.status === 'moved_out' ? `调至 ${lesson.movedToRoomId ?? '其他空间'}` : lesson.movedFromRoomId ? `由 ${lesson.movedFromRoomId} 调入` : null;
              return <li key={lesson.id} className={`flex items-start gap-3 py-2.5 ${current ? 'rounded-lg bg-white px-2' : ''}`}>
                <span className="w-[5.1rem] shrink-0 pt-0.5 text-[11px] tabular-nums text-crater">{lesson.start}–{lesson.end}</span>
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-[12px] font-medium text-ink">{lesson.title}</span>
                  {note && <span className="mt-1 block text-[10px] text-ember">{note}</span>}
                </span>
                {current && <span className="shrink-0 rounded-full bg-calm/10 px-2 py-0.5 text-[9px] text-calm">当前</span>}
                {row.emphasis === 'next' && <span className="shrink-0 rounded-full bg-ink/[0.06] px-2 py-0.5 text-[9px] text-crater">下一节</span>}
              </li>;
            })}
          </ol> : snapshot.data_state === 'valid' && <p className="mt-4 text-[12px] text-crater">今日没有课程记录；这不代表现场无人或空间可用。</p>}

          <p className="mt-3 border-t border-ink/[0.07] pt-2.5 text-[10px] leading-relaxed text-dust">
            计划课程和活动不代表传感器实测占用。{syncTime ? `最近同步：${syncTime}` : '尚无成功同步记录。'}
          </p>
        </>
      )}
    </section>
  );
};
