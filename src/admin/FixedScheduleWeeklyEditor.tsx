import { useState } from 'react';
import type { FixedScheduleDocument, FixedScheduleException, FixedScheduleRule } from '../features/tab/calendar';

const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
const field = 'min-w-0 rounded-lg border border-ink/15 bg-white px-2.5 py-2 text-[13px] text-ink';

export function FixedScheduleWeeklyEditor({ document, roomId, onChange }: {
  document: FixedScheduleDocument;
  roomId: string;
  onChange: (document: FixedScheduleDocument) => void;
}) {
  const [weekday, setWeekday] = useState(1);
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('08:30');
  const [end, setEnd] = useState('09:20');
  const [weekPattern, setWeekPattern] = useState<'every' | 'odd' | 'even'>('every');
  const [exceptionType, setExceptionType] = useState<FixedScheduleException['type']>('cancel');
  const [exceptionDate, setExceptionDate] = useState(document.validFrom);
  const [exceptionRule, setExceptionRule] = useState(document.rules[0]?.id ?? '');
  const [exceptionTitle, setExceptionTitle] = useState('');
  const [exceptionStart, setExceptionStart] = useState('');
  const [exceptionEnd, setExceptionEnd] = useState('');
  const [destinationRoomId, setDestinationRoomId] = useState('');
  const updateRule = (id: string, patch: Partial<FixedScheduleRule>) => onChange({ ...document, rules: document.rules.map((rule) => rule.id === id ? { ...rule, ...patch } : rule) });
  const updateException = (id: string, patch: Partial<FixedScheduleException>) => onChange({ ...document, exceptions: document.exceptions.map((item) => item.id === id ? { ...item, ...patch } : item) });
  const addRule = () => {
    if (!title.trim() || !roomId) return;
    const rule: FixedScheduleRule = { id: `rule-${crypto.randomUUID()}`, roomId, title: title.trim(), weekday, weekPattern, startsOn: document.validFrom, endsOn: document.validThrough, start, end };
    onChange({ ...document, rules: [...document.rules, rule] });
    setTitle('');
  };
  const addException = () => {
    if (!roomId || !exceptionDate || (exceptionType !== 'add' && !exceptionRule) || ((exceptionType === 'replace' || exceptionType === 'add') && !exceptionTitle.trim())) return;
    if ((exceptionType === 'replace' || exceptionType === 'add') && (!exceptionStart || !exceptionEnd || exceptionStart >= exceptionEnd)) return;
    if (exceptionType === 'move' && !destinationRoomId.trim()) return;
    const item: FixedScheduleException = {
      id: `exception-${crypto.randomUUID()}`, roomId, date: exceptionDate, type: exceptionType,
      ...(exceptionType === 'add' || exceptionType === 'replace' ? { title: exceptionTitle.trim() } : {}),
      ...(exceptionType === 'cancel' || exceptionType === 'move' || exceptionType === 'replace' ? { ruleId: exceptionRule } : {}),
      ...(exceptionType === 'move' && destinationRoomId.trim() ? { destinationRoomId: destinationRoomId.trim().toUpperCase() } : {}),
      ...(exceptionType === 'replace' || exceptionType === 'add' ? { start: exceptionStart, end: exceptionEnd } : {}),
    };
    onChange({ ...document, exceptions: [...document.exceptions, item] });
    setExceptionTitle(''); setExceptionStart(''); setExceptionEnd(''); setDestinationRoomId('');
  };
  const removeException = (id: string) => onChange({ ...document, exceptions: document.exceptions.filter((item) => item.id !== id) });

  return <section className="rounded-2xl border border-ink/10 bg-white/70 p-5" aria-label="周课表编辑器">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-[17px] font-semibold">周课表编辑</h2><p className="mt-1 text-[12px] text-crater">按周一至周日查看规则；修改后仍须生成预览并确认写入。</p></div>
      <span className="rounded-full bg-ink/5 px-3 py-1 text-[12px] text-crater">{document.validFrom} — {document.validThrough} · {document.anchorWeekPattern === 'odd' ? '单双周锚点：单周' : '单双周锚点：双周'}</span>
    </div>

    <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-7">
      {weekdays.map((day, index) => <div key={day} className="min-h-28 rounded-xl border border-ink/10 bg-white p-3">
        <h3 className="mb-2 text-[12px] font-semibold text-crater">周{day}</h3>
        <div className="space-y-2">{document.rules.filter((rule) => rule.weekday === index + 1).map((rule) => <article key={rule.id} className="rounded-lg bg-ink/[0.035] p-2">
          <input aria-label={`${rule.id} 课程名称`} className={`${field} w-full`} value={rule.title} onChange={(event) => onChange({ ...document, rules: document.rules.map((item) => item.id === rule.id ? { ...item, title: event.target.value } : item) })} />
          <select aria-label={`${rule.id} 星期`} className={`${field} mt-1 w-full`} value={rule.weekday} onChange={(event) => updateRule(rule.id, { weekday: Number(event.target.value) })}>{weekdays.map((value, index) => <option key={value} value={index + 1}>周{value}</option>)}</select>
          <div className="mt-1 grid grid-cols-2 gap-1"><input aria-label={`${rule.id} 开始时间`} type="time" className={field} value={rule.start} onChange={(event) => updateRule(rule.id, { start: event.target.value })} /><input aria-label={`${rule.id} 结束时间`} type="time" className={field} value={rule.end} onChange={(event) => updateRule(rule.id, { end: event.target.value })} /></div>
          <select aria-label={`${rule.id} 周期`} className={`${field} mt-1 w-full`} value={rule.weekPattern ?? 'every'} onChange={(event) => updateRule(rule.id, { weekPattern: event.target.value as FixedScheduleRule['weekPattern'] })}><option value="every">每周</option><option value="odd">单周</option><option value="even">双周</option></select>
          <div className="mt-1 grid grid-cols-2 gap-1"><input aria-label={`${rule.id} 有效起始日`} type="date" className={field} value={rule.startsOn} onChange={(event) => updateRule(rule.id, { startsOn: event.target.value })} /><input aria-label={`${rule.id} 有效结束日`} type="date" className={field} value={rule.endsOn} onChange={(event) => updateRule(rule.id, { endsOn: event.target.value })} /></div>
          <button type="button" aria-label={`删除 ${rule.title}`} className="mt-1 px-1 text-[12px] text-alert" onClick={() => onChange({ ...document, rules: document.rules.filter((item) => item.id !== rule.id), exceptions: document.exceptions.filter((item) => item.ruleId !== rule.id) })}>删除课程</button>
        </article>)}</div>
      </div>)}
    </div>

    <div className="mt-5 rounded-xl bg-ink/[0.035] p-4">
      <h3 className="text-[14px] font-semibold">添加周期课程</h3>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-6">
        <select aria-label="课程星期" className={field} value={weekday} onChange={(event) => setWeekday(Number(event.target.value))}>{weekdays.map((day, index) => <option key={day} value={index + 1}>周{day}</option>)}</select>
        <input aria-label="课程名称" className={field} placeholder="课程名称" value={title} onChange={(event) => setTitle(event.target.value)} />
        <select aria-label="单双周" className={field} value={weekPattern} onChange={(event) => setWeekPattern(event.target.value as typeof weekPattern)}><option value="every">每周</option><option value="odd">单周</option><option value="even">双周</option></select>
        <input aria-label="课程开始时间" type="time" className={field} value={start} onChange={(event) => setStart(event.target.value)} />
        <input aria-label="课程结束时间" type="time" className={field} value={end} onChange={(event) => setEnd(event.target.value)} />
        <button type="button" disabled={!title.trim()} className="rounded-full bg-ink px-4 py-2 text-[13px] font-medium text-white disabled:opacity-40" onClick={addRule}>添加到课表</button>
      </div>
    </div>

    <div className="mt-5 border-t border-ink/10 pt-4">
      <div className="flex items-center justify-between gap-3"><div><h3 className="text-[14px] font-semibold">日期例外</h3><p className="mt-1 text-[12px] text-crater">用于取消、调课、替换或单次加课；移动课程不会自动授权目标空间。</p></div><span className="text-[12px] text-crater">{document.exceptions.length} 条</span></div>
      {document.exceptions.map((item) => <div key={item.id} className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-ink/[0.035] px-3 py-2 text-[12px]"><strong>{item.date}</strong><span>{item.type}</span><span>{item.title ?? document.rules.find((rule) => rule.id === item.ruleId)?.title ?? item.ruleId}</span>{item.destinationRoomId && <span>→ {item.destinationRoomId}</span>}<button type="button" className="ml-auto text-alert" aria-label={`删除例外 ${item.id}`} onClick={() => removeException(item.id)}>删除</button></div>)}
      <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-7">
        <select aria-label="例外类型" className={field} value={exceptionType} onChange={(event) => setExceptionType(event.target.value as FixedScheduleException['type'])}><option value="cancel">取消</option><option value="move">调到其他空间</option><option value="replace">替换课程</option><option value="add">单次加课</option></select>
        <input aria-label="例外日期" type="date" className={field} value={exceptionDate} min={document.validFrom} max={document.validThrough} onChange={(event) => setExceptionDate(event.target.value)} />
        {exceptionType !== 'add' && <select aria-label="关联周期课程" className={field} value={exceptionRule} onChange={(event) => setExceptionRule(event.target.value)}><option value="">选择课程</option>{document.rules.map((rule) => <option key={rule.id} value={rule.id}>{weekdays[rule.weekday - 1]} · {rule.start} · {rule.title}</option>)}</select>}
        {(exceptionType === 'replace' || exceptionType === 'add') && <><input aria-label="例外课程名称" className={field} placeholder="课程名称" value={exceptionTitle} onChange={(event) => setExceptionTitle(event.target.value)} /><input aria-label="例外开始时间" type="time" className={field} value={exceptionStart} onChange={(event) => setExceptionStart(event.target.value)} /><input aria-label="例外结束时间" type="time" className={field} value={exceptionEnd} onChange={(event) => setExceptionEnd(event.target.value)} /></>}
        {exceptionType === 'move' && <input aria-label="目标空间" className={field} placeholder="目标空间 ID" value={destinationRoomId} onChange={(event) => setDestinationRoomId(event.target.value)} />}
        <button type="button" className="rounded-full border border-ink/15 px-4 py-2 text-[13px] font-medium text-ink" onClick={addException}>添加日期例外</button>
      </div>
    </div>
  </section>;
}
