import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Building2, CalendarDays, Cpu, Download, FileUp, KeyRound, LogOut, Plus, RefreshCw, RotateCcw, Save, Search, Settings2, ShieldOff, Trash2, Upload, Wifi } from 'lucide-react';
import { CAMPUS_SPACES } from '../data/floorplanData';
import { useToast } from '../components/ui/Toast';
import { dismissBootSplash } from '../bootSplash';
import { displayCode, displayName } from '../components/ui/format';
import { type CampusConfig, type RoomOverride, type SensorBinding, useCampusConfig, writeLocalConfig } from '../config/campusConfig';
import { type DeviceInfo, type LiveRoomReading, fetchDevices, fetchRoomReadings, formatAge } from '../services/sensorApi';
import type { AccessStatus } from '../types/campus';
import type { FixedScheduleDocument } from '../features/tab/calendar';
import { parseFixedScheduleCsv, parseFixedScheduleXlsx } from '../features/tab/fixedScheduleCsv';
import { FixedScheduleWeeklyEditor } from './FixedScheduleWeeklyEditor';

type Section = 'schedules' | 'events' | 'bookings' | 'sensors' | 'devices' | 'rooms' | 'site' | 'publish';

const SECTIONS: Array<{ id: Section; label: string; hint: string; icon: typeof Cpu }> = [
  { id: 'schedules', label: '空间课表', hint: '导入固定课表到共享日历', icon: CalendarDays },
  { id: 'events', label: '活动日历', hint: '发布、查看和取消空间活动', icon: CalendarDays },
  { id: 'bookings', label: '预约运营', hint: '空间政策与预约处理', icon: CalendarDays },
  { id: 'sensors', label: '传感器接入', hint: '房间与传感器的对应关系', icon: Cpu },
  { id: 'devices', label: 'TAB 终端', hint: '绑定、凭证轮换与停用', icon: Wifi },
  { id: 'rooms', label: '房间资料', hint: '名称、介绍、开放状态', icon: Building2 },
  { id: 'site', label: '站点设置', hint: '数据显示方式', icon: Settings2 },
  { id: 'publish', label: '发布配置', hint: '让所有访问者生效', icon: Upload },
];

const ACCESS_OPTIONS: Array<{ value: AccessStatus; label: string }> = [
  { value: 'open', label: '开放' }, { value: 'restricted', label: '需预约' }, { value: 'closed', label: '暂不开放' }, { value: 'unknown', label: '待确认' },
];

const input = 'w-full rounded-[10px] border hairline bg-white px-3 py-2 text-[14px] text-ink outline-none transition-shadow placeholder:text-dust focus:ring-2 focus:ring-flare/40';
const label = 'text-[13px] font-medium text-ink';
const card = 'rounded-[var(--radius-sheet)] border border-white/80 bg-white/70 p-6 shadow-[0_18px_48px_-24px_rgb(24_32_46/0.25)]';

const Switch: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string }> = ({ checked, onChange, label: text }) => (
  <button type="button" role="switch" aria-checked={checked} aria-label={text} onClick={() => onChange(!checked)} className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${checked ? 'bg-flare' : 'bg-haze'}`}>
    <span className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
  </button>
);

const StatusPill: React.FC<{ reading?: LiveRoomReading; testing?: boolean }> = ({ reading, testing }) => {
  if (testing) return <span className="rounded-full bg-regolith px-2.5 py-0.5 text-[12px] text-crater">测试中…</span>;
  if (!reading) return <span className="rounded-full bg-regolith px-2.5 py-0.5 text-[12px] text-crater">未测试</span>;
  const map = {
    live: ['bg-calm/10 text-calm', `在线，${formatAge(reading.ageMinutes)}`],
    stale: ['bg-flare-wash text-ember', `未更新，最后 ${formatAge(reading.ageMinutes)}`],
    empty: ['bg-regolith text-crater', '没有数据'],
    error: ['bg-alert/10 text-alert', reading.error ?? '连接失败'],
    loading: ['bg-regolith text-crater', '读取中'],
  } as const;
  const [tone, text] = map[reading.status];
  return <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-medium ${tone}`}>{text}</span>;
};

export const AdminPage: React.FC = () => {
  const toast = useToast();
  const { config, published, hasLocalChanges, ready } = useCampusConfig();
  const [draft, setDraft] = useState<CampusConfig>(config);
  const [section, setSection] = useState<Section>('sensors');
  const [devWritable, setDevWritable] = useState(false);

  useEffect(() => { setDraft(config); }, [config]);
  useEffect(() => {
    dismissBootSplash();
    document.title = '管理 · Moonshot Academy Campus';
    if (import.meta.env.DEV) fetch('/api/campus-config').then((r) => setDevWritable(r.ok)).catch(() => setDevWritable(false));
  }, []);

  const dirty = useMemo(() => JSON.stringify({ ...draft, updatedAt: undefined }) !== JSON.stringify({ ...config, updatedAt: undefined }), [draft, config]);
  const update = (patch: Partial<CampusConfig>) => setDraft((d) => ({ ...d, ...patch }));

  const save = () => {
    writeLocalConfig(draft);
    toast('已保存到本机，打开的地图页会立即使用新配置');
  };

  const signOut = async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    window.location.assign('/');
  };

  return (
    <div className="flex h-dvh w-screen overflow-hidden bg-[radial-gradient(ellipse_80%_70%_at_60%_30%,#f3f5f8_0%,#e3e7eb_60%,#d4dae1_100%)] text-ink">
      <aside className="flex w-64 shrink-0 flex-col gap-6 border-r hairline bg-white/40 p-5 max-md:hidden">
        <a href="/" className="flex items-center gap-2.5">
          <img src="/brand/mac-logo-192.webp" alt="" className="h-9 w-9" />
          <span>
            <span className="wordmark block text-[12px] font-semibold leading-tight">Moonshot Academy Campus</span>
            <span className="text-[12px] text-crater">管理</span>
          </span>
        </a>
        <nav className="flex flex-col gap-1" aria-label="管理分区">
          {SECTIONS.map(({ id, label: text, hint, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setSection(id)}
              aria-current={section === id ? 'page' : undefined}
              className={`flex items-start gap-3 rounded-[14px] px-3 py-2.5 text-left transition-colors ${section === id ? 'bg-ink text-white' : 'text-ink-soft hover:bg-white/80'}`}
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                <span className="block text-[14px] font-medium">{text}</span>
                <span className={`block text-[12px] ${section === id ? 'text-white/70' : 'text-crater'}`}>{hint}</span>
              </span>
            </button>
          ))}
        </nav>
        <div className="mt-auto space-y-3 text-[12px] leading-relaxed text-crater">
          <p className="flex items-center gap-2">
            <span className={`h-2 w-2 rounded-full ${hasLocalChanges ? 'bg-flare' : 'bg-calm'}`} />
            {hasLocalChanges ? '本机有尚未发布的修改' : '与已发布配置一致'}
          </p>
          <button type="button" onClick={() => { void signOut(); }} className="flex items-center gap-1.5 font-medium text-ink-soft hover:text-ink"><LogOut className="h-3.5 w-3.5" />退出登录</button>
          <a href="/" className="flex items-center gap-1.5 font-medium text-ink-soft hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" />返回地图</a>
        </div>
      </aside>

      <main className="scroll-quiet relative flex-1 overflow-y-auto">
        {/* Phone: section tabs */}
        <div className="sticky top-0 z-10 flex gap-1 overflow-x-auto border-b hairline bg-lunar/90 p-2 backdrop-blur md:hidden">
          <a href="/" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink-soft" aria-label="返回地图"><ArrowLeft className="h-4 w-4" /></a>
          <button type="button" onClick={() => { void signOut(); }} className="shrink-0 rounded-full px-3 py-1.5 text-[13px] font-medium text-ink-soft">退出</button>
          {SECTIONS.map(({ id, label: text }) => (
            <button key={id} onClick={() => setSection(id)} className={`shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium ${section === id ? 'bg-ink text-white' : 'text-ink-soft'}`}>{text}</button>
          ))}
        </div>

        <div className="mx-auto max-w-[920px] px-5 pb-32 pt-8 md:px-10 md:pt-12">
          {!ready ? (
            <p className="text-crater">正在读取配置…</p>
          ) : section === 'schedules' ? (
            <ScheduleImportSection />
          ) : section === 'events' ? (
            <EventsSection />
          ) : section === 'bookings' ? (
            <BookingOperationsSection />
          ) : section === 'sensors' ? (
            <SensorsSection draft={draft} update={update} />
          ) : section === 'devices' ? (
            <TabDevicesSection />
          ) : section === 'rooms' ? (
            <RoomsSection draft={draft} update={update} />
          ) : section === 'site' ? (
            <SiteSection draft={draft} update={update} />
          ) : (
            <PublishSection draft={draft} published={published} hasLocalChanges={hasLocalChanges} devWritable={devWritable} dirty={dirty} onImport={(cfg) => { setDraft(cfg); toast('已导入，检查无误后点“保存”'); }} />
          )}
        </div>

        {/* Save bar: only while there are unsaved edits. */}
        {dirty && (
          <div className="pointer-events-none fixed inset-x-0 bottom-6 z-20 flex justify-center px-4 md:pl-64">
            <div className="animate-rise pointer-events-auto flex items-center gap-3 rounded-full bg-ink py-2 pl-5 pr-2 text-[14px] text-white shadow-[0_18px_40px_-14px_rgb(24_32_46/0.7)]">
              有未保存的修改
              <button onClick={() => setDraft(config)} className="flex h-9 items-center gap-1.5 rounded-full px-3 text-white/80 hover:text-white"><RotateCcw className="h-4 w-4" />撤销</button>
              <button onClick={save} className="flex h-9 items-center gap-1.5 rounded-full bg-flare px-4 font-semibold hover:bg-ember active:scale-95"><Save className="h-4 w-4" />保存</button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

type SchedulePreview = {
  import_revision: string;
  source_revision: string;
  room_id: string;
  coverage: { start: string; end: string };
  materialized_entry_count: number;
  rule_count: number;
  exception_count: number;
  affected_rooms: string[];
  calendar_conflicts: Array<{ id: string; space_id: string; type: string; title: string; starts_at: string; ends_at: string }>;
};

const shanghaiDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());

const ScheduleImportSection: React.FC = () => {
  const campusSpaces = useMemo(() => [...CAMPUS_SPACES].sort((a, b) => a.id.localeCompare(b.id)), []);
  const [document, setDocument] = useState<FixedScheduleDocument | null>(null);
  const [roomId, setRoomId] = useState('');
  const [from, setFrom] = useState(shanghaiDate());
  const [days, setDays] = useState(31);
  const [preview, setPreview] = useState<SchedulePreview | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sources, setSources] = useState<ScheduleSourceRecord[]>([]);
  const [sourceRoom, setSourceRoom] = useState('');
  const [sourceType, setSourceType] = useState<'fixed' | 'seiue'>('fixed');
  const [sourceMode, setSourceMode] = useState<'demo' | 'production'>('production');
  const [placeId, setPlaceId] = useState('');
  const [sourceBusy, setSourceBusy] = useState(false);
  const [sourceError, setSourceError] = useState('');
  const [sourceNotice, setSourceNotice] = useState('');

  const loadSources = async () => {
    try {
      const response = await fetch('/api/admin/schedule-sources', { credentials: 'same-origin', cache: 'no-store' });
      if (!(response.headers.get('content-type') ?? '').includes('application/json')) throw new Error('管理 API 不可用：当前运行环境没有 Pages Functions。');
      const payload = await response.json().catch(() => ({})) as { sources?: ScheduleSourceRecord[]; error?: string };
      if (!response.ok) throw new Error(payload.error ?? `读取数据源失败（${response.status}）。`);
      const next = Array.isArray(payload.sources) ? payload.sources : [];
      setSources(next);
      if (!sourceRoom && (next[0]?.space_id || campusSpaces[0]?.id)) setSourceRoom(next[0]?.space_id ?? campusSpaces[0].id);
    } catch (cause) { setSourceError(cause instanceof Error ? cause.message : '读取课表数据源失败。'); }
  };
  useEffect(() => { void loadSources(); }, []);
  const selectedSource = sources.find((source) => source.space_id === sourceRoom);
  useEffect(() => {
    setSourceType(selectedSource?.type ?? 'fixed');
    setSourceMode(selectedSource?.mode ?? 'production');
    setPlaceId(selectedSource?.external_place_id ?? '');
  }, [selectedSource?.space_id, selectedSource?.type, selectedSource?.mode, selectedSource?.external_place_id]);
  const saveSource = async () => {
    if (!sourceRoom || sourceBusy) return;
    const mappingChanged = !!selectedSource && (selectedSource.type !== sourceType || selectedSource.mode !== sourceMode || (selectedSource.external_place_id ?? '') !== (sourceType === 'seiue' ? placeId : ''));
    if (mappingChanged && !window.confirm(`确认更换 ${sourceRoom} 的课表来源/空间映射？旧来源的未来日历占用将标记为已替代。`)) return;
    setSourceBusy(true); setSourceError(''); setSourceNotice('');
    try {
      const response = await fetch('/api/admin/schedule-sources', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ spaceId: sourceRoom, type: sourceType, mode: sourceMode, ...(sourceType === 'seiue' ? { externalPlaceId: placeId } : {}), ...(mappingChanged ? { confirmSourceSwitch: true } : {}) }) });
      if (!(response.headers.get('content-type') ?? '').includes('application/json')) throw new Error('管理 API 不可用：没有数据源配置被保存。');
      const payload = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? `保存数据源失败（${response.status}）。`);
      setSourceNotice('数据源配置已保存；配置仅建立映射，不会启用预约。');
      await loadSources();
    } catch (cause) { setSourceError(cause instanceof Error ? cause.message : '保存数据源失败。'); }
    finally { setSourceBusy(false); }
  };
  const syncSource = async () => {
    setSourceBusy(true); setSourceError(''); setSourceNotice('');
    try {
      const response = await fetch(`/api/admin/schedule-sources/${encodeURIComponent(sourceRoom)}/sync`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{}' });
      if (!(response.headers.get('content-type') ?? '').includes('application/json')) throw new Error('同步 API 不可用：当前运行环境没有 Pages Functions。');
      const payload = await response.json().catch(() => ({})) as { errorCode?: string; entryCount?: number; state?: string };
      if (!response.ok) throw new Error(payload.errorCode ?? `同步失败（${response.status}）。`);
      setSourceNotice(`已同步 ${payload.entryCount ?? 0} 条日历记录。`);
      await loadSources();
    } catch (cause) { setSourceError(cause instanceof Error ? cause.message : '手动同步失败。'); await loadSources(); }
    finally { setSourceBusy(false); }
  };

  const importFile = async (file?: File) => {
    setPreview(null); setResult(null); setError(null);
    if (!file) { setDocument(null); return; }
    if (file.size > 262_144) { setDocument(null); setError('课表文件最大 256 KB。'); return; }
    try {
      const extension = file.name.toLowerCase().split('.').pop();
      const parsed = (extension === 'csv' ? parseFixedScheduleCsv(await file.text())
        : extension === 'xlsx' ? await parseFixedScheduleXlsx(await file.arrayBuffer())
          : JSON.parse(await file.text())) as FixedScheduleDocument;
      const nextRoom = parsed.rules?.[0]?.roomId ?? parsed.exceptions?.[0]?.roomId ?? '';
      const recordRooms = [...(parsed.rules ?? []).map((rule) => rule.roomId), ...(parsed.exceptions ?? []).map((item) => item.roomId)];
      if (parsed.schemaVersion !== 1 || parsed.source?.type !== 'fixed' || !nextRoom || recordRooms.some((id) => id !== nextRoom)) throw new Error('当前导入器要求每个空间单独使用一份 Fixed Schedule 文件。');
      setDocument(parsed);
      setRoomId(nextRoom);
      setFrom(parsed.validFrom);
      const coveredDays = Math.floor((Date.parse(`${parsed.validThrough}T00:00:00Z`) - Date.parse(`${parsed.validFrom}T00:00:00Z`)) / 86_400_000) + 1;
      setDays(Math.max(1, Math.min(31, coveredDays)));
    } catch (cause) {
      setDocument(null);
      setError(cause instanceof Error ? cause.message : '无法识别 Fixed Schedule 文件。');
    }
  };

  const request = async (path: string, body: Record<string, unknown>, expected: number) => {
    const response = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok) {
      if (response.status === 401) throw new Error('需要有效的校园管理员会话；当前环境没有配置身份签发。');
      if (response.status === 403) throw new Error('请求未通过同源安全校验。');
      if (response.status === 404) throw new Error('课表 API 不可用：纯 Vite 开发模式不托管 Pages Functions；请使用 Pages 本地运行器并绑定测试 D1。没有数据写入。');
      throw new Error(typeof payload.error === 'string' ? payload.error : `课表服务返回 ${response.status}。`);
    }
    if (response.status !== expected) throw new Error(`课表服务返回了意外状态 ${response.status}。`);
    return payload;
  };

  const baseRequest = { roomId, from, days, document };
  const getPreview = async () => {
    setBusy(true); setError(null); setResult(null); setPreview(null);
    try { setPreview(await request('/api/admin/schedules/fixed', { ...baseRequest, preview: true }, 200) as unknown as SchedulePreview); }
    catch (cause) { setError(cause instanceof Error ? cause.message : '预览失败。'); }
    finally { setBusy(false); }
  };
  const commit = async () => {
    if (!preview) return;
    setBusy(true); setError(null);
    try {
      const saved = await request('/api/admin/schedules/fixed', { ...baseRequest, confirmRevision: preview.import_revision }, 201);
      setResult(`已写入 ${String(saved.materialized_entry_count)} 条共享日历课程记录。`);
      setPreview(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : '提交失败。'); }
    finally { setBusy(false); }
  };
  const loadStored = async () => {
    if (!roomId) return;
    setBusy(true); setError(null); setResult(null); setPreview(null);
    try {
      const response = await fetch(`/api/admin/schedules/fixed?roomId=${encodeURIComponent(roomId)}`, { credentials: 'same-origin' });
      const payload = await response.json().catch(() => ({})) as { error?: string; document?: FixedScheduleDocument };
      if (!response.ok) {
        if (response.status === 401) throw new Error('需要有效的校园管理员会话；当前环境没有配置身份签发。');
        if (response.status === 404 && payload.error === 'FIXED_SCHEDULE_SOURCE_NOT_FOUND') throw new Error('此空间尚无已保存的固定课表。');
        if (response.status === 404) throw new Error('课表 API 不可用：纯 Vite 开发模式不托管 Pages Functions；没有数据写入。');
        throw new Error(payload.error ?? `课表服务返回 ${response.status}。`);
      }
      const saved = payload.document;
      if (!saved && !response.headers.get('content-type')?.includes('application/json')) throw new Error('课表 API 不可用：纯 Vite 开发模式不托管 Pages Functions；没有数据写入。');
      if (!saved || saved.source?.type !== 'fixed' || !Array.isArray(saved.rules) || !Array.isArray(saved.exceptions)) throw new Error('服务端返回的固定课表格式无效。');
      setDocument(saved);
      setFrom(saved.validFrom);
      setDays(Math.max(1, Math.min(31, Math.floor((Date.parse(`${saved.validThrough}T00:00:00Z`) - Date.parse(`${saved.validFrom}T00:00:00Z`)) / 86_400_000) + 1)));
      setResult(`已载入 ${saved.rules.length} 条周期规则、${saved.exceptions.length} 条日期例外；请检查后再预览提交。`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : '载入已保存课表失败。'); }
    finally { setBusy(false); }
  };
  const refreshStored = async () => {
    setBusy(true); setError(null); setResult(null); setPreview(null);
    try {
      const refreshed = await request('/api/admin/schedules/refresh', { roomId, from, days }, 200);
      setResult(`已从已保存的周期规则刷新 ${String(refreshed.materialized_entry_count)} 条课程记录（${(refreshed.coverage as { start: string; end: string }).start} 至 ${(refreshed.coverage as { start: string; end: string }).end}）。`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : '刷新失败。'); }
    finally { setBusy(false); }
  };
  const invalidatePreview = () => { setPreview(null); setResult(null); };

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-[28px] font-semibold tracking-tight">空间课表</h1>
        <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-crater">导入固定周期课表，先检查覆盖范围和日历冲突，再原子写入 MAC 共享日历。此入口不会把历史 Week 12 数据当成现行课表。</p>
      </header>

      <section className={card} aria-label="空间课表来源配置">
        <h2 className="text-[17px] font-semibold">空间数据源</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-crater">每个空间只使用一个课表来源。SEIUE 凭证只配置在服务端；这里仅保存 place_id 映射和运行状态。</p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label><span className={label}>空间</span><select className={`${input} mt-1.5`} value={sourceRoom} onChange={(event) => setSourceRoom(event.target.value)}><option value="">选择空间</option>{campusSpaces.map((space) => <option key={space.id} value={space.id}>{space.id} · {displayName(space)}</option>)}</select></label>
          <label><span className={label}>来源</span><select className={`${input} mt-1.5`} value={sourceType} onChange={(event) => { const type = event.target.value as 'fixed' | 'seiue'; setSourceType(type); if (type === 'seiue') setSourceMode('production'); }}><option value="fixed">Fixed Schedule</option><option value="seiue">SEIUE API</option></select></label>
          <label><span className={label}>运行模式</span><select className={`${input} mt-1.5`} value={sourceMode} disabled={sourceType === 'seiue'} onChange={(event) => setSourceMode(event.target.value as 'demo' | 'production')}><option value="production">Production</option>{sourceType === 'fixed' && <option value="demo">Demo</option>}</select></label>
          {sourceType === 'seiue' && <label><span className={label}>SEIUE place_id</span><input inputMode="numeric" className={`${input} mt-1.5`} value={placeId} onChange={(event) => setPlaceId(event.target.value.replace(/\D/g, '').slice(0, 20))} placeholder="官方地点 ID" />
            <span className="mt-1 block text-[11px] text-crater">远程同步仅接受 production；请求类型映射与 OAuth scope 由服务端配置。</span></label>}
        </div>
        {selectedSource && <dl className="mt-4 grid gap-2 rounded-xl bg-regolith/70 p-3 text-[12px] sm:grid-cols-3"><div><dt className="text-crater">状态</dt><dd className="font-medium">{selectedSource.data_state ?? 'unavailable'}{selectedSource.last_error_code ? ` · ${selectedSource.last_error_code}` : ''}</dd></div><div><dt className="text-crater">最近成功同步</dt><dd className="font-medium">{selectedSource.last_success_at ?? '从未'}</dd></div><div><dt className="text-crater">覆盖范围</dt><dd className="font-medium">{selectedSource.coverage_start ?? '—'} 至 {selectedSource.coverage_end ?? '—'}</dd></div></dl>}
        <div className="mt-4 flex flex-wrap gap-2"><button type="button" disabled={!sourceRoom || sourceBusy} onClick={() => void saveSource()} className="h-9 rounded-full bg-ink px-4 text-[13px] font-medium text-white disabled:opacity-40">{sourceBusy ? '处理中…' : '保存来源配置'}</button>{selectedSource?.type === 'seiue' && selectedSource.mode === 'production' && <button type="button" disabled={sourceBusy} onClick={() => void syncSource()} className="h-9 rounded-full border border-ink/15 px-4 text-[13px] font-medium disabled:opacity-40"><RefreshCw className="mr-1.5 inline h-3.5 w-3.5" />手动同步</button>}</div>
        {sourceError && <p role="alert" className="mt-3 text-[13px] text-alert">{sourceError}</p>}{sourceNotice && <p role="status" className="mt-3 text-[13px] text-calm">{sourceNotice}</p>}
      </section>

      <section className={card}>
        <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-[14px] border border-dashed border-ink/20 bg-white/70 px-4 text-center hover:border-ink/40">
          <FileUp className="h-5 w-5 text-ink-soft" />
          <span className="text-[14px] font-medium text-ink">选择 Fixed Schedule JSON、CSV 或 XLSX</span>
          <span className="text-[12px] text-crater">一个空间一份文件，最大 256 KB</span>
          <input type="file" accept="application/json,.json,text/csv,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.xlsx" className="sr-only" onChange={(event) => void importFile(event.target.files?.[0])} />
        </label>
        {document && <p className="mt-3 text-[13px] text-ink-soft">已载入 {document.rules.length} 条周期规则、{document.exceptions.length} 条日期例外；来源 fixed · {document.source.mode}。</p>}

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <label><span className={label}>空间 ID</span><input className={`${input} mt-1.5`} value={roomId} readOnly={!!document} onChange={(event) => { setRoomId(event.target.value.trim().toUpperCase()); invalidatePreview(); }} /></label>
          <label><span className={label}>物化起始日</span><input type="date" className={`${input} mt-1.5`} value={from} onChange={(event) => { setFrom(event.target.value); invalidatePreview(); }} /></label>
          <label><span className={label}>覆盖天数（最多 31 天）</span><input type="number" min={1} max={31} className={`${input} mt-1.5`} value={days} onChange={(event) => { setDays(Number(event.target.value)); invalidatePreview(); }} /></label>
        </div>
        {document && <FixedScheduleWeeklyEditor key={`${roomId}-${document.validFrom}-${document.validThrough}`} document={document} roomId={roomId} onChange={(next) => { setDocument(next); invalidatePreview(); }} />}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button disabled={!document || !roomId || !from || days < 1 || days > 31 || busy} onClick={() => void getPreview()} className="flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-[14px] font-medium text-white hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-40"><Search className="h-4 w-4" />{busy ? '处理中…' : '生成导入预览'}</button>
          <button disabled={!roomId || busy} onClick={() => void loadStored()} className="h-10 rounded-full border border-ink/15 px-4 text-[14px] font-medium text-ink hover:bg-white disabled:cursor-not-allowed disabled:opacity-40">载入已保存课表</button>
          <button disabled={!roomId || !from || days < 1 || days > 31 || busy} onClick={() => void refreshStored()} className="h-10 rounded-full border border-ink/15 px-4 text-[14px] font-medium text-ink hover:bg-white disabled:cursor-not-allowed disabled:opacity-40">刷新已保存课表</button>
          <span className="text-[12px] text-crater">管理员会话必需；没有本地假登录或公开写接口。</span>
        </div>
        <p className="mt-2 text-[12px] text-crater">刷新会按已保存的单双周锚点、周期规则和日期例外重新物化所选窗口；不会覆盖规则，也不会调用 SEIUE。</p>
        {error && <p role="alert" className="mt-4 rounded-[10px] bg-alert/10 px-3 py-2 text-[13px] text-alert">{error}</p>}
        {result && <p role="status" className="mt-4 rounded-[10px] bg-calm/10 px-3 py-2 text-[13px] text-calm">{result}</p>}
      </section>

      {preview && (
        <section className={card} aria-label="课表导入预览">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div><h2 className="text-[17px] font-semibold">导入预览 · {preview.room_id}</h2><p className="mt-1 text-[13px] text-crater">{preview.coverage.start} 至 {preview.coverage.end} · {preview.materialized_entry_count} 条日历记录</p></div>
            <span className={`rounded-full px-3 py-1 text-[12px] font-medium ${preview.calendar_conflicts.length ? 'bg-alert/10 text-alert' : 'bg-calm/10 text-calm'}`}>{preview.calendar_conflicts.length ? `${preview.calendar_conflicts.length} 项日历重叠` : '未发现日历重叠'}</span>
          </div>
          <dl className="mt-5 grid gap-3 text-[13px] sm:grid-cols-3">
            <div><dt className="text-crater">周期规则</dt><dd className="mt-1 font-medium">{preview.rule_count}</dd></div>
            <div><dt className="text-crater">日期例外</dt><dd className="mt-1 font-medium">{preview.exception_count}</dd></div>
            <div><dt className="text-crater">受影响空间</dt><dd className="mt-1 font-medium">{preview.affected_rooms.join('、')}</dd></div>
          </dl>
          {preview.calendar_conflicts.length > 0 && <ul className="mt-4 max-h-48 space-y-2 overflow-y-auto rounded-[12px] bg-alert/5 p-3 text-[12px] text-ink-soft">{preview.calendar_conflicts.map((entry) => <li key={entry.id}>{entry.space_id} · {entry.type} · {entry.title} · {entry.starts_at}–{entry.ends_at}</li>)}</ul>}
          <p className="mt-4 break-all text-[11px] text-dust">确认版本 {preview.import_revision}</p>
          <button disabled={busy} onClick={() => void commit()} className="mt-4 h-10 rounded-full bg-flare px-5 text-[14px] font-semibold text-white hover:bg-ember disabled:opacity-40">{busy ? '提交中…' : '确认并写入共享日历'}</button>
        </section>
      )}
    </div>
  );
};

interface ScheduleSourceRecord {
  id: string; space_id: string; type: 'fixed' | 'seiue'; mode: 'demo' | 'production'; external_place_id: string | null;
  data_state: string; last_success_at: string | null; coverage_start: string | null; coverage_end: string | null; last_error_code: string | null;
}

interface BookingAdminRecord { id: string; user_id: string; display_name: string | null; space_id: string; title: string; starts_at: string; ends_at: string; status: string; purpose: string | null }
const BookingOperationsSection: React.FC = () => {
  const spaces = useMemo(() => [...CAMPUS_SPACES].sort((a, b) => a.id.localeCompare(b.id)), []);
  const [spaceId, setSpaceId] = useState(spaces[0]?.id ?? '');
  const [bookable, setBookable] = useState(false);
  const [hoursJson, setHoursJson] = useState('');
  const [rulesJson, setRulesJson] = useState('');
  const [bookings, setBookings] = useState<BookingAdminRecord[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const loadPolicy = async (id: string) => {
    if (!id) return;
    try {
      const response = await fetch(`/api/admin/spaces/${encodeURIComponent(id)}/policy`, { credentials: 'same-origin', cache: 'no-store' });
      if (!(response.headers.get('content-type') ?? '').includes('application/json')) throw new Error('管理 API 不可用：当前运行环境没有 Pages Functions。');
      const body = await response.json() as { bookable?: number; opening_hours?: unknown; booking_rules?: unknown; error?: string };
      if (!response.ok) throw new Error(body.error ?? `读取空间政策失败（${response.status}）。`);
      setBookable(body.bookable === 1);
      setHoursJson(body.opening_hours ? JSON.stringify(body.opening_hours, null, 2) : '{\n  "mon": [{ "start": "08:00", "end": "18:00" }]\n}');
      setRulesJson(body.booking_rules ? JSON.stringify(body.booking_rules, null, 2) : JSON.stringify({ slot_minutes: 30, min_duration_minutes: 30, max_duration_minutes: 120, max_advance_days: 7, freshness_minutes: 30 }, null, 2));
    } catch (cause) { setError(cause instanceof Error ? cause.message : '读取空间政策失败。'); }
  };
  const loadBookings = async () => {
    try {
      const response = await fetch('/api/admin/bookings', { credentials: 'same-origin', cache: 'no-store' });
      if (!(response.headers.get('content-type') ?? '').includes('application/json')) throw new Error('预约运营 API 不可用：当前运行环境没有 Pages Functions。');
      const body = await response.json() as { bookings?: BookingAdminRecord[]; error?: string };
      if (!response.ok) throw new Error(body.error ?? `读取预约失败（${response.status}）。`);
      setBookings(Array.isArray(body.bookings) ? body.bookings : []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : '读取预约失败。'); }
  };
  useEffect(() => { void loadPolicy(spaceId); void loadBookings(); }, []);
  const savePolicy = async () => {
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/admin/spaces/${encodeURIComponent(spaceId)}/policy`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ bookable, openingHours: JSON.parse(hoursJson), bookingRules: JSON.parse(rulesJson) }) });
      if (!(response.headers.get('content-type') ?? '').includes('application/json')) throw new Error('管理 API 不可用：没有预约政策被保存。');
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(body.error === 'SCHOOL_POLICY_APPROVAL_REQUIRED' ? '该空间仍未登记校方预约政策批准；服务端拒绝启用预约。' : body.error ?? `保存政策失败（${response.status}）。`);
      setNotice(bookable ? '预约规则已保存。' : '规则已保存，空间仍保持不可预约。');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '保存预约政策失败。'); }
    finally { setBusy(false); }
  };
  const cancelBooking = async (booking: BookingAdminRecord) => {
    if (!window.confirm(`取消 ${booking.space_id} 的预约 ${booking.id}？`)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/bookings/${encodeURIComponent(booking.id)}/cancel`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{}' });
      if (!(response.headers.get('content-type') ?? '').includes('application/json')) throw new Error('预约 API 不可用：当前运行环境没有 Pages Functions。');
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? `取消预约失败（${response.status}）。`);
      setNotice(`已取消预约 ${booking.id}。`); await loadBookings();
    } catch (cause) { setError(cause instanceof Error ? cause.message : '取消预约失败。'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-6">
    <header><h1 className="text-[28px] font-semibold tracking-tight">预约运营</h1><p className="mt-2 text-[14px] leading-relaxed text-crater">所有空间默认不可预约。启用操作还要求服务端登记校方批准的空间 ID；未获批准时，后端会拒绝打开预约。</p></header>
    <section className={card}>
      <h2 className="text-[17px] font-semibold">空间预约规则</h2>
      <label className="mt-4 block"><span className={label}>空间</span><select className={`${input} mt-1.5`} value={spaceId} onChange={(event) => { setSpaceId(event.target.value); setError(''); void loadPolicy(event.target.value); }}>
        {spaces.map((space) => <option key={space.id} value={space.id}>{space.id} · {displayName(space)}</option>)}
      </select></label>
      <div className="mt-4 flex items-center gap-3"><Switch checked={bookable} onChange={setBookable} label="允许预约" /><span className="text-[13px]">{bookable ? '请求启用预约' : '不可预约（默认）'}</span></div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2"><label><span className={label}>开放时间（Asia/Shanghai JSON）</span><textarea className={`${input} mt-1.5 min-h-36 font-mono text-[12px]`} value={hoursJson} onChange={(event) => setHoursJson(event.target.value)} /></label><label><span className={label}>预约规则 JSON</span><textarea className={`${input} mt-1.5 min-h-36 font-mono text-[12px]`} value={rulesJson} onChange={(event) => setRulesJson(event.target.value)} /></label></div>
      <p className="mt-2 text-[11px] text-crater">规则键：slot_minutes、min_duration_minutes、max_duration_minutes、max_advance_days、freshness_minutes。开放日使用 mon–sun，区间格式 HH:mm。</p>
      <button type="button" disabled={busy || !spaceId} onClick={() => void savePolicy()} className="mt-4 h-10 rounded-full bg-ink px-5 text-[13px] font-medium text-white disabled:opacity-40">保存空间规则</button>
    </section>
    <section className={card}><div className="flex items-center justify-between"><h2 className="text-[17px] font-semibold">预约记录</h2><button type="button" onClick={() => void loadBookings()} className="text-[13px] text-ink-soft">刷新</button></div>
      {bookings.length === 0 ? <p className="mt-4 text-[13px] text-crater">当前没有预约记录。</p> : <ul className="mt-4 divide-y divide-ink/10">{bookings.map((booking) => <li key={booking.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-[13px]"><div><strong>{booking.space_id}</strong><span className="ml-2">{booking.title}</span><p className="mt-1 text-[11px] text-crater">{formatAdminTimestamp(booking.starts_at)} – {formatAdminTimestamp(booking.ends_at)} · {booking.display_name ?? booking.user_id} · {booking.status}</p></div>{booking.status !== 'cancelled' && <button type="button" disabled={busy} onClick={() => void cancelBooking(booking)} className="rounded-full border border-alert/30 px-3 py-1.5 text-alert disabled:opacity-40">取消预约</button>}</li>)}</ul>}
    </section>
    {error && <p role="alert" className="rounded-xl bg-alert/10 p-3 text-[13px] text-alert">{error}</p>}{notice && <p role="status" className="rounded-xl bg-calm/10 p-3 text-[13px] text-calm">{notice}</p>}
  </div>;
};

interface AdminEvent {
  id: string;
  space_id: string;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string;
  visibility: 'public' | 'campus' | 'private';
  status: 'active' | 'cancelled' | 'conflict' | 'superseded';
}

const shanghaiInputValue = (date: Date) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${value('year')}-${value('month')}-${value('day')}T${value('hour')}:${value('minute')}`;
};

const eventDate = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

interface TabDeviceRecord {
  id: string;
  hardware_model: string | null;
  firmware_version: string | null;
  state: 'active' | 'pending' | 'suspended' | 'retired' | string;
  space_id: string | null;
  binding_revision: number | null;
  bound_at: string | null;
  revoked_at: string | null;
  last_heartbeat_at: string | null;
  last_displayed_revision: string | null;
  last_error_code: string | null;
}

async function tabAdminJson(response: Response): Promise<Record<string, unknown>> {
  if (!(response.headers.get('content-type') ?? '').includes('application/json')) throw new Error('管理 API 当前不可用；本地静态预览没有 Pages Functions。');
  const body = await response.json() as Record<string, unknown>;
  if (!response.ok) {
    const code = typeof body.error === 'string' ? body.error : 'REQUEST_FAILED';
    if (response.status === 401 || code === 'ADMIN_AUTH_REQUIRED') throw new Error('需要已验证的管理员账号。学校身份登录尚未配置。');
    throw new Error(`终端操作未完成（${code}）。`);
  }
  return body;
}

function formatAdminTimestamp(value: string | null): string {
  if (!value || !Number.isFinite(Date.parse(value))) return '从未';
  return new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

const TabDevicesSection: React.FC = () => {
  const [devices, setDevices] = useState<TabDeviceRecord[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [spaceId, setSpaceId] = useState('');
  const [hardwareModel, setHardwareModel] = useState('');
  const [firmwareArtifact, setFirmwareArtifact] = useState<File | null>(null);
  const [firmwareReleaseMetadata, setFirmwareReleaseMetadata] = useState<File | null>(null);
  const [releaseNotice, setReleaseNotice] = useState('');
  const releaseFormRef = useRef<HTMLFormElement>(null);
  const [rebindSpaces, setRebindSpaces] = useState<Record<string, string>>({});
  const [oneTimeToken, setOneTimeToken] = useState<{ deviceId: string; token: string; reason: string } | null>(null);
  const spaces = useMemo(() => [...CAMPUS_SPACES].sort((a, b) => a.id.localeCompare(b.id)), []);

  const load = async () => {
    setError('');
    try {
      const body = await tabAdminJson(await fetch('/api/admin/devices', { credentials: 'same-origin', cache: 'no-store' }));
      setDevices(Array.isArray(body.devices) ? body.devices as TabDeviceRecord[] : []);
    } catch (cause) {
      setDevices([]);
      setError(cause instanceof Error ? cause.message : '读取终端列表失败。');
    }
  };
  useEffect(() => { void load(); }, []);

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!spaceId || !hardwareModel.trim() || busy) return;
    setBusy('create'); setError('');
    try {
      const result = await tabAdminJson(await fetch('/api/admin/devices', {
        method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ space_id: spaceId, hardware_model: hardwareModel.trim() }),
      }));
      if (typeof result.device_token !== 'string' || typeof result.device_id !== 'string') throw new Error('服务端未返回一次性设备凭证。');
      setOneTimeToken({ deviceId: result.device_id, token: result.device_token, reason: '注册成功。此凭证只显示这一次，请立即写入设备的本地配置并安全保存。' });
      setHardwareModel(''); setSpaceId(''); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : '注册终端失败。'); }
    finally { setBusy(''); }
  };

  const rebind = async (device: TabDeviceRecord) => {
    const target = rebindSpaces[device.id];
    if (!target || target === device.space_id || busy) return;
    if (!window.confirm(`将 ${device.id} 从 ${device.space_id ?? '未绑定'} 迁移到 ${target}？旧设备凭证会立即失效。`)) return;
    setBusy(device.id); setError('');
    try {
      const result = await tabAdminJson(await fetch(`/api/admin/devices/${encodeURIComponent(device.id)}/binding`, {
        method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ space_id: target }),
      }));
      if (typeof result.device_token === 'string') setOneTimeToken({ deviceId: device.id, token: result.device_token, reason: '空间已迁移，旧凭证已撤销。必须将新凭证写入设备后才能恢复连接。' });
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : '迁移终端失败。'); }
    finally { setBusy(''); }
  };

  const changeState = async (device: TabDeviceRecord, state: 'suspended' | 'retired') => {
    const action = state === 'retired' ? '永久退役' : '暂停';
    if (busy || !window.confirm(`确认${action} ${device.id}？设备凭证会立即失效${state === 'retired' ? '，绑定也会撤销' : ''}。`)) return;
    setBusy(device.id); setError('');
    try {
      await tabAdminJson(await fetch(`/api/admin/devices/${encodeURIComponent(device.id)}/state`, {
        method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ state }),
      }));
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : '更新终端状态失败。'); }
    finally { setBusy(''); }
  };

  const publishRelease = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!firmwareArtifact || !firmwareReleaseMetadata || busy) return;
    setError(''); setReleaseNotice('');
    let metadata: Record<string, unknown>;
    try { metadata = JSON.parse(await firmwareReleaseMetadata.text()) as Record<string, unknown>; }
    catch { setError('发布清单不是有效 JSON。'); return; }
    const version = typeof metadata.version === 'string' ? metadata.version : '未知版本';
    const model = typeof metadata.hardware_model === 'string' ? metadata.hardware_model : '未知型号';
    if (!window.confirm(`发布固件 ${version}（${model}）？所有该型号且启用 OTA 的终端都可能收到更新。`)) return;
    const form = new FormData();
    form.set('metadata', JSON.stringify(metadata));
    form.set('firmware', firmwareArtifact, firmwareArtifact.name);
    setBusy('release');
    try {
      const result = await tabAdminJson(await fetch('/api/admin/firmware/releases', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', body: form,
      }));
      setReleaseNotice(`已发布 ${String(result.version)} · ${String(result.hardware_model)} · ${String(result.sha256)}`);
      setFirmwareArtifact(null); setFirmwareReleaseMetadata(null);
      releaseFormRef.current?.reset();
    } catch (cause) { setError(cause instanceof Error ? cause.message : '固件发布失败。'); }
    finally { setBusy(''); }
  };

  return <div className="space-y-6">
    <header>
      <h1 className="text-[28px] font-semibold tracking-tight">TAB 终端</h1>
      <p className="mt-2 max-w-[66ch] text-[15px] leading-relaxed text-crater">设备凭证仅在注册或迁移时显示一次。硬件型号必须与实际设备一致；此处不会替设备刷写或部署固件。</p>
    </header>

    <section className={card}>
      <h2 className="text-[17px] font-semibold">注册并绑定终端</h2>
      <form onSubmit={create} className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <label><span className={label}>空间</span><select required value={spaceId} onChange={(e) => setSpaceId(e.target.value)} className={`${input} mt-1.5`}><option value="">选择绑定空间</option>{spaces.map((space) => <option key={space.id} value={space.id}>{space.id} · {displayName(space)}</option>)}</select></label>
        <label><span className={label}>实际硬件型号</span><input required maxLength={120} value={hardwareModel} onChange={(e) => setHardwareModel(e.target.value)} className={`${input} mt-1.5`} placeholder="填写设备与面板的准确型号" /></label>
        <button disabled={!spaceId || !hardwareModel.trim() || Boolean(busy)} className="flex h-10 items-center justify-center gap-1.5 rounded-full bg-ink px-4 text-[13px] font-medium text-white hover:bg-ink-soft disabled:opacity-50"><Plus className="h-4 w-4" />{busy === 'create' ? '注册中…' : '注册终端'}</button>
      </form>
    </section>

    <section className={card}>
      <div className="flex items-center justify-between gap-3"><div><h2 className="text-[17px] font-semibold">设备清单</h2><p className="mt-1 text-[13px] text-crater">心跳超过 5 分钟视为离线；画面版本由 TAB 上报。</p></div><button onClick={() => void load()} className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border hairline bg-white px-3 text-[13px] text-ink-soft"><RefreshCw className="h-4 w-4" />刷新</button></div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-alert/10 p-3 text-[13px] leading-5 text-alert">{error}</p>}
      {devices === null ? <p className="mt-4 text-[13px] text-crater">正在读取设备清单…</p> : devices.length === 0 && !error ? <p className="mt-4 text-[13px] text-crater">目前没有已注册的 TAB 终端。</p> : devices.length > 0 && <ul className="mt-4 divide-y divide-ink/10">
        {devices.map((device) => <li key={device.id} className="py-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className={`h-2 w-2 rounded-full ${device.state === 'active' && device.last_heartbeat_at && Date.now() - Date.parse(device.last_heartbeat_at) < 5 * 60_000 ? 'bg-calm' : 'bg-dust'}`} />
            <strong className="text-[14px]">{device.id}</strong>
            <span className="rounded-full bg-ink/[0.05] px-2 py-1 text-[11px] text-crater">{device.state}</span>
            <span className="text-[12px] text-crater">{device.hardware_model ?? '型号未记录'} · {device.firmware_version ?? '固件未知'}</span>
          </div>
          <div className="mt-2 grid gap-1 text-[12px] text-crater sm:grid-cols-2">
            <span>绑定：{device.space_id ?? '无'} · revision {device.binding_revision ?? '—'}</span>
            <span>最近心跳：{formatAdminTimestamp(device.last_heartbeat_at)}</span>
            <span className="truncate">画面：{device.last_displayed_revision ?? '尚未确认'}</span>
            {device.last_error_code && <span className="text-alert">设备错误：{device.last_error_code}</span>}
          </div>
          {device.state === 'active' && <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="min-w-[220px] flex-1"><span className="sr-only">{device.id} 新绑定空间</span><select value={rebindSpaces[device.id] ?? ''} onChange={(e) => setRebindSpaces((current) => ({ ...current, [device.id]: e.target.value }))} className={`${input} text-[12px]`}><option value="">迁移到其他空间…</option>{spaces.filter((space) => space.id !== device.space_id).map((space) => <option key={space.id} value={space.id}>{space.id} · {displayName(space)}</option>)}</select></label>
            <button onClick={() => void rebind(device)} disabled={!rebindSpaces[device.id] || Boolean(busy)} className="flex h-9 items-center gap-1 rounded-full border hairline px-3 text-[12px] text-ink-soft disabled:opacity-40"><RotateCcw className="h-3.5 w-3.5" />迁移并轮换凭证</button>
            <button onClick={() => void changeState(device, 'suspended')} disabled={Boolean(busy)} className="flex h-9 items-center gap-1 rounded-full border border-flare/20 px-3 text-[12px] text-ember disabled:opacity-40"><ShieldOff className="h-3.5 w-3.5" />暂停</button>
            <button onClick={() => void changeState(device, 'retired')} disabled={Boolean(busy)} className="flex h-9 items-center gap-1 rounded-full border border-alert/20 px-3 text-[12px] text-alert disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" />退役</button>
          </div>}
        </li>)}
      </ul>}
    </section>

    <section className={card}>
      <h2 className="text-[17px] font-semibold">发布已签名固件</h2>
      <p className="mt-1 max-w-[70ch] text-[13px] leading-5 text-crater">先在受控环境生成 `release.json` 与固件文件。服务端会重新校验签名和摘要，并发布到私有存储；发布后，同型号且启用 OTA 的终端可以获取。这里不接收或保存签名私钥。</p>
      <form ref={releaseFormRef} onSubmit={publishRelease} className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <label><span className={label}>固件文件（.bin）</span><input required type="file" accept=".bin,application/octet-stream" onChange={(event) => setFirmwareArtifact(event.target.files?.[0] ?? null)} className={`${input} mt-1.5`} /></label>
        <label><span className={label}>签名发布清单（release.json）</span><input required type="file" accept=".json,application/json" onChange={(event) => setFirmwareReleaseMetadata(event.target.files?.[0] ?? null)} className={`${input} mt-1.5`} /></label>
        <button disabled={!firmwareArtifact || !firmwareReleaseMetadata || Boolean(busy)} className="flex h-10 items-center justify-center gap-1.5 rounded-full bg-flare px-4 text-[13px] font-medium text-white disabled:opacity-50">{busy === 'release' ? '校验并发布中…' : '发布 OTA 固件'}</button>
      </form>
      {releaseNotice && <p role="status" className="mt-3 break-all rounded-xl bg-calm/10 p-3 text-[12px] text-calm">{releaseNotice}</p>}
      <p className="mt-3 text-[11px] text-ember">发布是管理员写操作，会立即进入该硬件型号的 OTA 通道。生产环境尚未配置签名密钥与设备信任根。</p>
    </section>

    {oneTimeToken && <div role="dialog" aria-modal="true" aria-labelledby="tab-token-title" className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4" onClick={() => setOneTimeToken(null)}>
      <section className="w-full max-w-xl rounded-3xl bg-white p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <h2 id="tab-token-title" className="flex items-center gap-2 text-lg font-semibold"><KeyRound className="h-5 w-5 text-flare" />一次性设备凭证</h2>
        <p className="mt-2 text-sm leading-6 text-crater">{oneTimeToken.reason} 关闭后页面不会再次显示该值。</p>
        <p className="mt-3 text-xs text-crater">{oneTimeToken.deviceId}</p>
        <code className="mt-2 block max-h-28 overflow-auto break-all rounded-xl bg-ink/[0.04] p-3 text-xs">{oneTimeToken.token}</code>
        <div className="mt-4 flex justify-end gap-2"><button onClick={async () => { try { await navigator.clipboard.writeText(oneTimeToken.token); } catch { setError('剪贴板不可用，请在关闭前手动复制一次性凭证。'); } }} className="h-10 rounded-full border hairline px-4 text-sm">复制凭证</button><button onClick={() => setOneTimeToken(null)} className="h-10 rounded-full bg-ink px-4 text-sm font-medium text-white">已保存并关闭</button></div>
        <p className="mt-3 text-[11px] text-ember">仅保存 SHA-256 摘要，不会把明文凭证写进 MAC 配置或浏览器存储。</p>
      </section>
    </div>}
  </div>;
};

const EventsSection: React.FC = () => {
  const [events, setEvents] = useState<AdminEvent[] | null>(null);
  const [spaceId, setSpaceId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const initialStart = useMemo(() => {
    const date = new Date();
    date.setMinutes(Math.ceil(date.getMinutes() / 30) * 30, 0, 0);
    return shanghaiInputValue(date);
  }, []);
  const [startsAt, setStartsAt] = useState(initialStart);
  const [endsAt, setEndsAt] = useState(() => {
    const date = new Date();
    date.setMinutes(Math.ceil(date.getMinutes() / 30) * 30 + 60, 0, 0);
    return shanghaiInputValue(date);
  });
  const [visibility, setVisibility] = useState<AdminEvent['visibility']>('public');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    setError(null);
    try {
      const response = await fetch('/api/events', { credentials: 'same-origin' });
      const payload = await response.json().catch(() => ({})) as { events?: AdminEvent[]; error?: string };
      if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('活动 API 不可用：当前纯 Vite 服务不托管 Pages Functions。');
      if (!response.ok) throw new Error(payload.error ?? (response.status === 404 ? '活动 API 不可用：当前纯 Vite 服务不托管 Pages Functions。' : `活动服务返回 ${response.status}。`));
      setEvents(Array.isArray(payload.events) ? payload.events : []);
    } catch (cause) {
      setEvents([]);
      setError(cause instanceof Error ? cause.message : '读取活动失败。');
    }
  };

  useEffect(() => { void load(); }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError(null); setNotice(null);
    try {
      if (!spaceId || !title.trim() || !startsAt || !endsAt) throw new Error('请填写活动空间、标题和起止时间。');
      const starts = new Date(`${startsAt}:00+08:00`);
      const ends = new Date(`${endsAt}:00+08:00`);
      if (!Number.isFinite(starts.getTime()) || !Number.isFinite(ends.getTime()) || starts >= ends) throw new Error('结束时间必须晚于开始时间。');
      const response = await fetch('/api/events', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'idempotency-key': idempotencyKey },
        body: JSON.stringify({ space_id: spaceId, title: title.trim(), description: description.trim(), starts_at: starts.toISOString(), ends_at: ends.toISOString(), visibility }),
      });
      const payload = await response.json().catch(() => ({})) as { error?: string; id?: string };
      if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('活动 API 不可用：请使用 Pages 本地运行器和测试 D1；没有数据写入。');
      if (!response.ok) {
        if (response.status === 401) throw new Error('需要有效的校园管理员会话；当前环境没有配置身份签发。');
        if (response.status === 403) throw new Error('请求未通过同源安全校验。');
        if (response.status === 404) throw new Error('活动 API 不可用：请使用 Pages 本地运行器和测试 D1；没有数据写入。');
        if (response.status === 409) throw new Error('该空间在所选时间已有冲突日历记录。');
        throw new Error(payload.error ?? `活动服务返回 ${response.status}。`);
      }
      setNotice(payload.id ? `活动已加入共享空间日历（${payload.id}）。` : '活动已加入共享空间日历。');
      setTitle(''); setDescription('');
      setIdempotencyKey(crypto.randomUUID());
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '发布活动失败。');
    } finally { setBusy(false); }
  };

  const cancel = async (item: AdminEvent) => {
    if (!window.confirm(`取消「${item.title}」？该操作会同步更新共享日历与 TAB。`)) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const response = await fetch(`/api/admin/events/${encodeURIComponent(item.id)}`, {
        method: 'PATCH', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'cancelled' }),
      });
      const payload = await response.json().catch(() => ({})) as { error?: string };
      if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('活动 API 不可用：当前纯 Vite 服务不托管 Pages Functions。');
      if (!response.ok) {
        if (response.status === 401) throw new Error('需要有效的校园管理员会话；当前环境没有配置身份签发。');
        if (response.status === 404 && payload.error !== 'EVENT_NOT_FOUND') throw new Error('活动 API 不可用：当前纯 Vite 服务不托管 Pages Functions。');
        if (response.status === 404) throw new Error('找不到该活动。');
        throw new Error(payload.error ?? `活动服务返回 ${response.status}。`);
      }
      setNotice('活动已取消，共享日历与 TAB 会读取更新后的状态。');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '取消活动失败。');
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-[28px] font-semibold tracking-tight">活动日历</h1>
        <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-crater">活动与课程、预约写入同一空间日历。时间按校园时区 Asia/Shanghai 提交；空间冲突由服务端拒绝。</p>
      </header>
      <form className={card} onSubmit={(event) => void submit(event)}>
        <h2 className="text-[17px] font-semibold">发布空间活动</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <label className="md:col-span-2"><span className={label}>活动标题</span><input className={`${input} mt-1.5`} maxLength={180} required value={title} onChange={(event) => setTitle(event.target.value)} placeholder="例如：开放工作室" /></label>
          <label><span className={label}>空间</span><select className={`${input} mt-1.5`} required value={spaceId} onChange={(event) => setSpaceId(event.target.value)}><option value="">选择空间</option>{CAMPUS_SPACES.map((space) => <option key={space.id} value={space.id}>{displayName(space)}</option>)}</select></label>
          <label><span className={label}>可见范围</span><select className={`${input} mt-1.5`} value={visibility} onChange={(event) => setVisibility(event.target.value as AdminEvent['visibility'])}><option value="public">公开</option><option value="campus">校园成员</option><option value="private">仅组织者与管理员</option></select></label>
          <label><span className={label}>开始时间 · Asia/Shanghai</span><input type="datetime-local" className={`${input} mt-1.5`} required value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label>
          <label><span className={label}>结束时间 · Asia/Shanghai</span><input type="datetime-local" className={`${input} mt-1.5`} required value={endsAt} onChange={(event) => setEndsAt(event.target.value)} /></label>
          <label className="md:col-span-2"><span className={label}>活动说明（可选）</span><textarea className={`${input} mt-1.5 min-h-24 resize-y`} maxLength={4000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="说明活动内容或参与方式" /></label>
        </div>
        <button disabled={busy} className="mt-5 flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-[14px] font-medium text-white hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-40"><Plus className="h-4 w-4" />{busy ? '处理中…' : '发布活动'}</button>
        <p className="mt-2 text-[12px] text-crater">需要管理员会话。成功发布后，活动进入 MAC 共享日历并可用于空间状态和 TAB 画面。</p>
      </form>

      <section className={card}>
        <div className="flex items-center justify-between gap-4"><div><h2 className="text-[17px] font-semibold">即将开始的活动</h2><p className="mt-1 text-[13px] text-crater">根据当前活动 API 的可见范围返回。</p></div><button type="button" onClick={() => void load()} disabled={busy} className="flex h-9 items-center gap-1.5 rounded-full border hairline bg-white px-3 text-[13px] font-medium text-ink-soft hover:text-ink disabled:opacity-40"><RefreshCw className="h-4 w-4" />刷新</button></div>
        {events === null ? <p className="mt-5 text-[14px] text-crater">正在读取活动…</p> : events.length === 0 ? <p className="mt-5 text-[14px] text-crater">暂时没有可见的即将开始活动。</p> : (
          <ul className="mt-4 divide-y divide-ink/10">{events.map((item) => {
            const space = CAMPUS_SPACES.find((entry) => entry.id === item.space_id);
            return <li key={item.id} className="flex flex-wrap items-center gap-3 py-4"><div className="min-w-[220px] flex-1"><p className="font-medium text-ink">{item.title}</p><p className="mt-1 text-[13px] text-crater">{space ? displayName(space) : item.space_id} · {eventDate.format(new Date(item.starts_at))}–{eventDate.format(new Date(item.ends_at))} · {{ public: '公开', campus: '校园', private: '私有' }[item.visibility]}</p>{item.description && <p className="mt-1 max-w-[64ch] text-[13px] text-ink-soft">{item.description}</p>}</div><span className="rounded-full bg-calm/10 px-2.5 py-1 text-[12px] text-calm">{item.status === 'active' ? '已发布' : item.status}</span>{item.status === 'active' && <button type="button" disabled={busy} onClick={() => void cancel(item)} className="h-9 rounded-full border border-alert/20 px-3 text-[13px] text-alert hover:bg-alert/5 disabled:opacity-40">取消活动</button>}</li>;
          })}</ul>
        )}
      </section>
      {error && <p role="alert" className="rounded-[10px] bg-alert/10 px-3 py-2 text-[13px] text-alert">{error}</p>}
      {notice && <p role="status" className="rounded-[10px] bg-calm/10 px-3 py-2 text-[13px] text-calm">{notice}</p>}
    </div>
  );
};

/* ---------------------------------------------------------------- sensors */

const SensorsSection: React.FC<{ draft: CampusConfig; update: (p: Partial<CampusConfig>) => void }> = ({ draft, update }) => {
  const [results, setResults] = useState<Record<string, LiveRoomReading>>({});
  const [testing, setTesting] = useState<Record<string, boolean>>({});
  const [devices, setDevices] = useState<DeviceInfo[] | null>(null);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const api = draft.sensorApi;

  const setBinding = (id: string, patch: Partial<SensorBinding>) =>
    update({ sensors: draft.sensors.map((b) => (b.id === id ? { ...b, ...patch } : b)) });
  const addBinding = (locationId = '') =>
    update({ sensors: [...draft.sensors, { id: `binding-${Date.now()}`, roomId: '', locationId, enabled: true }] });
  const removeBinding = (id: string) => update({ sensors: draft.sensors.filter((b) => b.id !== id) });

  const test = async (binding: SensorBinding) => {
    setTesting((t) => ({ ...t, [binding.id]: true }));
    const result = await fetchRoomReadings(draft, binding);
    setResults((r) => ({ ...r, [binding.id]: result }));
    setTesting((t) => ({ ...t, [binding.id]: false }));
  };
  const loadDevices = async () => {
    setDeviceError(null);
    try { setDevices(await fetchDevices(api.baseUrl)); } catch (e) { setDeviceError(e instanceof TypeError ? '接口没有响应，稍后点“刷新”再试' : (e as Error).message || '接口没有响应'); setDevices([]); }
  };

  useEffect(() => { loadDevices(); draft.sensors.forEach((b) => b.locationId && test(b)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [api.baseUrl]);

  const boundLocations = new Set(draft.sensors.map((b) => b.locationId));

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-[28px] font-semibold tracking-tight">传感器接入</h1>
        <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-crater">绑定后，这个房间在地图上显示传感器的真实读数。</p>
      </header>

      <section className={card}>
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-[17px] font-semibold">房间绑定</h2>
          <button onClick={() => addBinding()} className="flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-[13px] font-medium text-white hover:bg-ink-soft active:scale-95"><Plus className="h-4 w-4" />添加绑定</button>
        </div>
        <datalist id="room-options">
          {CAMPUS_SPACES.map((s) => <option key={s.id} value={s.id}>{displayName(s)}</option>)}
        </datalist>
        <datalist id="location-options">
          {(devices ?? []).map((d) => <option key={d.device_id} value={d.location_id}>{d.device_id}</option>)}
        </datalist>

        {draft.sensors.length === 0 ? (
          <p className="mt-6 text-[14px] text-crater">还没有绑定任何传感器。从下方设备列表里选一个，或者点“添加绑定”手动填写。</p>
        ) : (
          <ul className="mt-4 divide-y divide-ink/10">
            {draft.sensors.map((b) => {
              const room = CAMPUS_SPACES.find((s) => s.id === b.roomId);
              const result = results[b.id];
              return (
                <li key={b.id} className="py-5">
                  <div className="grid items-end gap-3 md:grid-cols-[1fr_1fr_auto]">
                    <label>
                      <span className={label}>房间</span>
                      <input list="room-options" className={`${input} mt-1.5`} value={b.roomId} onChange={(e) => setBinding(b.id, { roomId: e.target.value.trim().toUpperCase() })} placeholder="例如 M104" />
                      <span className={`mt-1 block text-[12px] ${b.roomId && !room ? 'text-alert' : 'text-crater'}`}>{b.roomId ? (room ? displayName(room) : '图纸上没有这个房间') : ' '}</span>
                    </label>
                    <label>
                      <span className={label}>传感器位置编号</span>
                      <input list="location-options" className={`${input} mt-1.5`} value={b.locationId} onChange={(e) => setBinding(b.id, { locationId: e.target.value.trim() })} placeholder="例如 M1" />
                      <span className="mt-1 block text-[12px] text-crater">{b.note || ' '}</span>
                    </label>
                    <div className="flex items-center gap-2 pb-6">
                      <Switch checked={b.enabled} onChange={(v) => setBinding(b.id, { enabled: v })} label="启用" />
                      <button onClick={() => test(b)} disabled={!b.locationId} className="flex h-9 items-center gap-1.5 rounded-full border hairline bg-white px-3 text-[13px] font-medium text-ink-soft hover:text-ink disabled:opacity-40"><Wifi className="h-4 w-4" />测试</button>
                      <button onClick={() => removeBinding(b.id)} aria-label="删除绑定" className="grid h-9 w-9 place-items-center rounded-full text-dust hover:bg-alert/10 hover:text-alert"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-soft">
                    <StatusPill reading={result} testing={testing[b.id]} />
                    {result?.latest && (
                      <>
                        <span>温度 <strong className="font-semibold text-ink">{result.latest.temperature ?? '—'}°C</strong></span>
                        <span>湿度 <strong className="font-semibold text-ink">{result.latest.humidity ?? '—'}%</strong></span>
                        <span>CO₂ <strong className="font-semibold text-ink">{result.latest.co2 ?? '—'} ppm</strong></span>
                        <span className="text-crater">{result.series.length} 条读数，设备 {result.deviceId}</span>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={card}>
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-[17px] font-semibold">接口上的设备</h2>
            <p className="mt-1 text-[13px] text-crater">5 分钟内没有联系的设备显示为离线。</p>
          </div>
          <button onClick={loadDevices} className="flex h-9 items-center gap-1.5 rounded-full border hairline bg-white px-3 text-[13px] font-medium text-ink-soft hover:text-ink active:scale-95"><RefreshCw className="h-4 w-4" />刷新</button>
        </div>
        {deviceError && <p className="mt-4 text-[13px] text-alert">读不到设备列表：{deviceError}</p>}
        {devices === null ? (
          <p className="mt-4 text-[13px] text-crater">读取中…</p>
        ) : devices.length === 0 && !deviceError ? (
          <p className="mt-4 text-[13px] text-crater">接口上还没有设备。</p>
        ) : (
          <ul className="mt-4 divide-y divide-ink/10">
            {devices.map((d) => {
              const online = d.handshake_status !== 'expired';
              const lastUpload = d.last_upload_at ? (Date.now() - Date.parse(d.last_upload_at)) / 60000 : undefined;
              return (
                <li key={d.device_id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-4">
                  <span className="flex min-w-[180px] items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${online ? 'live-dot bg-calm' : 'bg-dust'}`} />
                    <span className="text-[14px] font-medium">{d.device_id}</span>
                  </span>
                  <span className="text-[13px] text-ink-soft">位置 <strong className="font-semibold text-ink">{d.location_id}</strong></span>
                  <span className="text-[13px] text-crater">{online ? '在线' : '离线'}，最后上传 {formatAge(lastUpload) || '未知'}</span>
                  <span className="text-[13px] text-crater">{d.record_count ?? 0} 条记录</span>
                  <span className="ml-auto">
                    {boundLocations.has(d.location_id) ? (
                      <span className="text-[13px] text-calm">已绑定</span>
                    ) : (
                      <button onClick={() => addBinding(d.location_id)} className="rounded-full bg-flare px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-ember active:scale-95">绑定到房间</button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <details className={`${card} group`}>
        <summary className="flex cursor-pointer list-none items-center justify-between text-[17px] font-semibold">
          高级设置
          <span className="text-[13px] font-normal text-crater group-open:hidden">接口地址、刷新间隔、数据来源</span>
        </summary>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <label className="md:col-span-2">
            <span className={label}>接口地址</span>
            <input className={`${input} mt-1.5`} value={api.baseUrl} onChange={(e) => update({ sensorApi: { ...api, baseUrl: e.target.value } })} placeholder="https://map.georgehan0514.top" />
            <span className="mt-1 block text-[12px] text-crater">读取 {api.baseUrl.replace(/\/+$/, '')}/api/readings?location=位置编号&hours={api.historyHours}</span>
          </label>
          <label>
            <span className={label}>数据提供者名称</span>
            <input className={`${input} mt-1.5`} value={api.providerName ?? ''} onChange={(e) => update({ sensorApi: { ...api, providerName: e.target.value } })} placeholder="georgehan0514.top" />
          </label>
          <label>
            <span className={label}>数据提供者链接</span>
            <input className={`${input} mt-1.5`} value={api.providerUrl ?? ''} onChange={(e) => update({ sensorApi: { ...api, providerUrl: e.target.value } })} placeholder="https://georgehan0514.top/" />
            <span className="mt-1 block text-[12px] text-crater">显示在房间环境数据下方，留空则不显示</span>
          </label>
          {([
            ['refreshSeconds', '刷新间隔', '秒', 15],
            ['staleMinutes', '超过多久算“未更新”', '分钟', 1],
            ['historyHours', '趋势时长', '小时', 1],
          ] as const).map(([key, text, unit, min]) => (
            <label key={key}>
              <span className={label}>{text}</span>
              <div className="relative mt-1.5">
                <input type="number" min={min} className={`${input} pr-14`} value={api[key]} onChange={(e) => update({ sensorApi: { ...api, [key]: Math.max(min, Number(e.target.value) || min) } })} />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-dust">{unit}</span>
              </div>
            </label>
          ))}
        </div>
      </details>
    </div>
  );
};

/* ------------------------------------------------------------------ rooms */

const RoomsSection: React.FC<{ draft: CampusConfig; update: (p: Partial<CampusConfig>) => void }> = ({ draft, update }) => {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('M104');
  const rooms = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CAMPUS_SPACES.filter((s) => !q || s.id.toLowerCase().includes(q) || s.name.toLowerCase().includes(q));
  }, [query]);
  const base = CAMPUS_SPACES.find((s) => s.id === selected);
  const override = draft.rooms[selected] ?? {};

  const setOverride = (patch: Partial<RoomOverride>) => {
    const next: RoomOverride = { ...override, ...patch };
    (Object.keys(next) as Array<keyof RoomOverride>).forEach((k) => {
      const v = next[k];
      if (v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) delete next[k];
    });
    const rooms = { ...draft.rooms };
    if (Object.keys(next).length) rooms[selected] = next; else delete rooms[selected];
    update({ rooms });
  };

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-[28px] font-semibold tracking-tight">房间资料</h1>
        <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-crater">修改地图和房间详情里显示的文字。留空的项目沿用默认内容。</p>
      </header>
      <div className="grid gap-6 md:grid-cols-[260px_1fr]">
        <section className={`${card} !p-3`}>
          <label className="flex h-10 items-center gap-2 rounded-[10px] border hairline bg-white px-3">
            <Search className="h-4 w-4 text-dust" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索房间" aria-label="搜索房间" className="min-w-0 flex-1 bg-transparent text-[14px] outline-none" />
          </label>
          <ul className="scroll-quiet mt-2 max-h-[60vh] overflow-y-auto">
            {rooms.map((s) => (
              <li key={s.id}>
                <button onClick={() => setSelected(s.id)} className={`flex w-full items-center gap-3 rounded-[10px] px-3 py-2 text-left transition-colors ${selected === s.id ? 'bg-ink text-white' : 'hover:bg-white'}`}>
                  <span className={`wordmark w-14 shrink-0 text-[11px] ${selected === s.id ? 'text-white/70' : 'text-crater'}`}>{displayCode(s.id)}</span>
                  <span className="min-w-0 flex-1 truncate text-[14px]">{draft.rooms[s.id]?.name ?? displayName(s)}</span>
                  {draft.rooms[s.id] && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-flare" title="已修改" />}
                </button>
              </li>
            ))}
          </ul>
        </section>

        {base && (
          <section className={card}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="wordmark text-[32px] font-semibold leading-none">{displayCode(base.id) || displayName(base)}</div>
                <p className="mt-2 text-[14px] text-crater">{displayName(base)}</p>
              </div>
              {draft.rooms[selected] && (
                <button onClick={() => { const rooms = { ...draft.rooms }; delete rooms[selected]; update({ rooms }); }} className="flex h-9 items-center gap-1.5 rounded-full border hairline bg-white px-3 text-[13px] text-ink-soft hover:text-ink"><RotateCcw className="h-4 w-4" />恢复默认</button>
              )}
            </div>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <label><span className={label}>名称</span><input className={`${input} mt-1.5`} value={override.name ?? ''} placeholder={base.name} onChange={(e) => setOverride({ name: e.target.value })} /></label>
              <label><span className={label}>英文名</span><input className={`${input} mt-1.5`} value={override.englishName ?? ''} placeholder={base.englishName ?? '可不填'} onChange={(e) => setOverride({ englishName: e.target.value })} /></label>
              <label className="md:col-span-2"><span className={label}>介绍</span><textarea rows={3} className={`${input} mt-1.5 resize-none leading-relaxed`} value={override.description ?? ''} placeholder={base.description} onChange={(e) => setOverride({ description: e.target.value })} /></label>
              <label>
                <span className={label}>准入</span>
                <select className={`${input} mt-1.5`} value={override.access ?? ''} onChange={(e) => setOverride({ access: (e.target.value || undefined) as AccessStatus | undefined })}>
                  <option value="">默认（{ACCESS_OPTIONS.find((o) => o.value === base.access)?.label}）</option>
                  {ACCESS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </label>
              <label><span className={label}>可容纳人数</span><input type="number" min={0} className={`${input} mt-1.5`} value={override.capacity ?? ''} placeholder={base.capacity ? String(base.capacity) : '可不填'} onChange={(e) => setOverride({ capacity: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) })} /></label>
              <label className="md:col-span-2">
                <span className={label}>设施 <span className="font-normal text-dust">用逗号分隔</span></span>
                <input className={`${input} mt-1.5`} value={override.features?.join('，') ?? ''} placeholder={base.features.join('，') || '例如：投影仪，白板'} onChange={(e) => setOverride({ features: e.target.value.split(/[,，、]/).map((f) => f.trim()).filter(Boolean) })} />
              </label>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------- site */

const SiteSection: React.FC<{ draft: CampusConfig; update: (p: Partial<CampusConfig>) => void }> = ({ draft, update }) => (
  <div className="space-y-8">
    <header>
      <h1 className="text-[28px] font-semibold tracking-tight">站点设置</h1>
      <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-crater">决定没有接入真实传感器的房间怎样显示。</p>
    </header>
    <section className={card}>
      <div className="flex items-start justify-between gap-6">
        <div>
          <h2 className="text-[17px] font-semibold">显示演示环境数据</h2>
          <p className="mt-1 max-w-[56ch] text-[14px] leading-relaxed text-crater">开启时，没有传感器的房间显示内置的演示数值，并标注“演示数据”。关闭后，这些房间显示“未接入传感器”，环境图层里也不再着色，只有真实传感器的房间有颜色。</p>
        </div>
        <Switch checked={draft.display.showDemoEnvironment} onChange={(v) => update({ display: { ...draft.display, showDemoEnvironment: v } })} label="显示演示环境数据" />
      </div>
    </section>
  </div>
);

/* ---------------------------------------------------------------- publish */

const PublishSection: React.FC<{
  draft: CampusConfig; published: CampusConfig; hasLocalChanges: boolean; devWritable: boolean; dirty: boolean; onImport: (c: CampusConfig) => void;
}> = ({ draft, published, hasLocalChanges, devWritable, dirty, onImport }) => {
  const toast = useToast();
  const json = JSON.stringify({ ...draft, updatedAt: new Date().toISOString() }, null, 2);

  const download = () => {
    const url = URL.createObjectURL(new Blob([json + '\n'], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'campus-config.json' });
    a.click();
    URL.revokeObjectURL(url);
    toast('已下载 campus-config.json');
  };
  const writeToProject = async () => {
    const response = await fetch('/api/campus-config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: json });
    const body = await response.json().catch(() => ({}));
    if (response.ok) toast('已写入 public/campus-config.json，提交并推送后对所有人生效');
    else toast(body.error ?? '写入失败', 'error');
  };
  const importFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed?.version !== 1 || !Array.isArray(parsed.sensors)) throw new Error();
      onImport({ ...draft, ...parsed });
    } catch {
      toast('这个文件不是有效的配置文件', 'error');
    }
  };

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-[28px] font-semibold tracking-tight">发布配置</h1>
        <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-crater">“保存”只改这台设备。要让所有人看到：</p>
        <ol className="mt-3 space-y-1.5 text-[14px] text-ink-soft">
          <li><span className="mr-2 font-semibold text-ink">1</span>点“下载配置文件”（本机开发时可直接点“写入项目文件”）</li>
          <li><span className="mr-2 font-semibold text-ink">2</span>放到项目的 public/campus-config.json</li>
          <li><span className="mr-2 font-semibold text-ink">3</span>提交并推送到 main，网站会自动更新</li>
        </ol>
      </header>

      <section className={card}>
        <dl className="grid gap-4 text-[14px] md:grid-cols-3">
          <div><dt className="text-crater">已发布的传感器绑定</dt><dd className="mt-1 text-[22px] font-semibold">{published.sensors.length}</dd></div>
          <div><dt className="text-crater">本机配置</dt><dd className="mt-1 text-[15px] font-medium">{hasLocalChanges ? '有本机修改' : '与已发布一致'}</dd></div>
          <div><dt className="text-crater">房间资料修改</dt><dd className="mt-1 text-[22px] font-semibold">{Object.keys(draft.rooms).length}</dd></div>
        </dl>
        {dirty && <p className="mt-4 rounded-[10px] bg-flare-wash px-3 py-2 text-[13px] text-ember">还有没保存的修改。导出的文件会包含它们。</p>}
        <div className="mt-6 flex flex-wrap gap-2">
          <button onClick={download} className="flex h-10 items-center gap-2 rounded-full bg-flare px-5 text-[14px] font-semibold text-white hover:bg-ember active:scale-95"><Download className="h-4 w-4" />下载配置文件</button>
          {devWritable && (
            <button onClick={writeToProject} className="flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-[14px] font-medium text-white hover:bg-ink-soft active:scale-95"><Save className="h-4 w-4" />写入项目文件</button>
          )}
          <label className="flex h-10 cursor-pointer items-center gap-2 rounded-full border hairline bg-white px-5 text-[14px] font-medium text-ink-soft hover:text-ink">
            <FileUp className="h-4 w-4" />导入配置文件
            <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
          </label>
          {hasLocalChanges && (
            <button onClick={() => { writeLocalConfig(null); toast('已清除本机修改，恢复为已发布配置'); }} className="flex h-10 items-center gap-2 rounded-full px-4 text-[14px] text-crater hover:text-alert"><RotateCcw className="h-4 w-4" />清除本机修改</button>
          )}
        </div>
        {!devWritable && <p className="mt-3 text-[12px] text-dust">“写入项目文件”只在本机运行 npm run dev 时出现。</p>}
      </section>

      <details className={`${card} group`}>
        <summary className="cursor-pointer list-none text-[15px] font-medium text-ink-soft hover:text-ink">查看配置内容</summary>
        <pre className="scroll-quiet mt-4 max-h-[420px] overflow-auto rounded-[12px] bg-ink p-4 text-[12px] leading-relaxed text-white/85">{json}</pre>
      </details>
    </div>
  );
};
