import type { AuthDatabase } from './auth';
import { mapSeiueCalendarType, SeiueClient, SeiueClientError, type SeiueConfig, type SeiuePlaceEvent } from './seiueClient';
import { shanghaiDate } from './deviceApi';

type D1 = AuthDatabase & {
  batch(statements: Array<ReturnType<AuthDatabase['prepare']>>): Promise<Array<{ success: boolean; meta?: { changes?: number } }>>;
};

export interface SeiueSyncEnvironment extends SeiueConfig { DB?: D1 }
interface SourceRow { id: string; space_id: string; type: string; mode: 'demo' | 'production'; external_place_id: string | null; data_state: 'valid' | 'stale' | 'unavailable'; last_success_at: string | null; sync_lock_token?: string | null }
interface CalendarWrite { id: string; space_id: string; type: 'course' | 'event' | 'closure'; title: string; starts_at: string; ends_at: string; status: 'active'; source: 'seiue'; source_id: string; source_revision: string; blocks_booking: 1 }

const DAY_MS = 86_400_000;
const DAY = (value: string, offset: number) => new Date(Date.parse(`${value}T00:00:00Z`) + offset * DAY_MS).toISOString().slice(0, 10);
const utcBoundary = (date: string) => new Date(`${date}T00:00:00+08:00`).toISOString();
const localQueryBoundary = (date: string) => `${date} 00:00:00`;
const encoder = new TextEncoder();

async function sha256(value: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function eventTime(value: string): { date: string; instant: string } {
  const match = /^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(value);
  if (!match || Number(match[2]) > 23 || Number(match[3]) > 59 || Number(match[4]) > 59) throw new SeiueClientError('SEIUE_RESPONSE_INVALID');
  const local = `${match[1]}T${match[2]}:${match[3]}:${match[4]}+08:00`;
  const parsed = new Date(local);
  const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(parsed);
  const expected = `${match[1]} ${match[2]}:${match[3]}:${match[4]}`;
  if (!Number.isFinite(parsed.getTime()) || parts !== expected) throw new SeiueClientError('SEIUE_RESPONSE_INVALID');
  return { date: match[1], instant: parsed.toISOString() };
}

export async function buildSeiueCalendarEntries(spaceId: string, placeId: number, events: SeiuePlaceEvent[], config: SeiueConfig): Promise<{ entries: CalendarWrite[]; revision: string }> {
  if (!config.typeMap || Object.keys(config.typeMap).length === 0) throw new SeiueClientError('SEIUE_TYPE_MAP_REQUIRED');
  const normalized = events.map((event) => {
    const start = eventTime(event.start_time), end = eventTime(event.end_time);
    if (event.place_id !== placeId || start.instant >= end.instant) throw new SeiueClientError('SEIUE_RESPONSE_INVALID');
    const type = mapSeiueCalendarType(config, event.type);
    const title = event.title.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
    if (!title) throw new SeiueClientError('SEIUE_RESPONSE_INVALID');
    return { type, source_type: event.type, title, starts_at: start.instant, ends_at: end.instant };
  }).sort((a, b) => a.starts_at.localeCompare(b.starts_at) || a.ends_at.localeCompare(b.ends_at) || a.title.localeCompare(b.title) || a.type.localeCompare(b.type));
  const occurrence = new Map<string, number>();
  const rows = [] as Array<{ type: 'course' | 'event' | 'closure'; source_type: string; title: string; starts_at: string; ends_at: string; source_id: string }>;
  for (const event of normalized) {
    const semantic = JSON.stringify(event);
    const ordinal = occurrence.get(semantic) ?? 0;
    occurrence.set(semantic, ordinal + 1);
    rows.push({ ...event, source_id: `${placeId}:${await sha256(semantic)}:${ordinal}` });
  }
  const revision = await sha256(JSON.stringify(rows.map(({ type, title, starts_at, ends_at, source_id }) => ({ type, title, starts_at, ends_at, source_id }))));
  const entries: CalendarWrite[] = [];
  for (const row of rows) entries.push({
    id: `cal_${await sha256(`${spaceId}\u0000${row.source_id}`)}`,
    space_id: spaceId,
    type: row.type,
    title: row.title,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    status: 'active',
    source: 'seiue',
    source_id: row.source_id,
    source_revision: revision,
    blocks_booking: 1,
  });
  return { entries, revision };
}

export interface SeiueSyncResult { spaceId: string; state: 'synced' | 'stale' | 'skipped'; entryCount?: number; revision?: string; errorCode?: string }

function safeErrorCode(error: unknown): string {
  if (error instanceof SeiueClientError) return error.code;
  const text = error instanceof Error ? error.message : '';
  if (/SPACE_TIME_CONFLICT/.test(text)) return 'SEIUE_CALENDAR_CONFLICT';
  if (text === 'SEIUE_TYPE_MAP_REQUIRED' || text === 'SEIUE_EVENT_TYPE_UNMAPPED') return text;
  return 'SEIUE_SYNC_FAILED';
}

async function markFailure(db: D1, source: SourceRow, lockToken: string, errorCode: string, now: Date): Promise<void> {
  await db.batch([
    db.prepare(`UPDATE schedule_sources SET data_state=CASE WHEN last_success_at IS NULL THEN 'unavailable' ELSE 'stale' END,
      last_error_code=?,last_error_at=?,sync_lock_token=NULL,sync_lock_until=NULL,updated_at=? WHERE id=? AND sync_lock_token=?`)
      .bind(errorCode, now.toISOString(), now.toISOString(), source.id, lockToken),
    db.prepare(`INSERT INTO audit_logs (id,actor_type,actor_id,action,resource_type,resource_id,metadata_json)
      SELECT ?,'system','mac-seiue-sync','schedule.seiue_sync_failed','schedule_source',?,? WHERE EXISTS
        (SELECT 1 FROM schedule_sources WHERE id=? AND sync_lock_token=?)`)
      .bind(`audit_${crypto.randomUUID()}`, source.id, JSON.stringify({ spaceId: source.space_id, code: errorCode }), source.id, lockToken),
  ]);
}

export async function syncSeiueSource(input: {
  db: D1;
  source: SourceRow;
  client: Pick<SeiueClient, 'getPlaceEvents'>;
  config: SeiueConfig;
  now?: Date;
}): Promise<SeiueSyncResult> {
  const { db, source, client, config } = input;
  const now = input.now ?? new Date();
  if (source.type !== 'seiue' || source.mode !== 'production' || !source.external_place_id || !/^\d+$/.test(source.external_place_id) || !Number.isSafeInteger(Number(source.external_place_id)) || Number(source.external_place_id) <= 0) {
    return { spaceId: source.space_id, state: 'stale', errorCode: 'SEIUE_SOURCE_CONFIG_INVALID' };
  }
  if (!config.typeMap || Object.keys(config.typeMap).length === 0) {
    const nowIso = now.toISOString();
    await db.prepare(`UPDATE schedule_sources SET data_state=CASE WHEN last_success_at IS NULL THEN 'unavailable' ELSE 'stale' END,
      last_error_code='SEIUE_TYPE_MAP_REQUIRED',last_error_at=?,updated_at=? WHERE id=? AND type='seiue'`)
      .bind(nowIso, nowIso, source.id).run();
    return { spaceId: source.space_id, state: 'stale', errorCode: 'SEIUE_TYPE_MAP_REQUIRED' };
  }
  const lockToken = crypto.randomUUID();
  const lockUntil = new Date(now.getTime() + 4 * 60_000).toISOString();
  const locked = await db.prepare(`UPDATE schedule_sources SET sync_lock_token=?,sync_lock_until=?
    WHERE id=? AND type='seiue' AND mode='production' AND (sync_lock_until IS NULL OR sync_lock_until<=?) RETURNING id,space_id,type,mode,external_place_id,data_state,last_success_at,sync_lock_token`)
    .bind(lockToken, lockUntil, source.id, now.toISOString()).first<SourceRow>();
  if (!locked) return { spaceId: source.space_id, state: 'skipped', errorCode: 'SEIUE_SYNC_ALREADY_RUNNING' };

  try {
    const from = DAY(shanghaiDate(now), -1);
    const through = DAY(shanghaiDate(now), 30);
    const endExclusive = DAY(through, 1);
    const placeId = Number(locked.external_place_id);
    const events = await client.getPlaceEvents(config, placeId, localQueryBoundary(from), localQueryBoundary(endExclusive));
    const { entries, revision } = await buildSeiueCalendarEntries(locked.space_id, placeId, events, config);
    if (entries.length > 2_000) throw new SeiueClientError('SEIUE_RESPONSE_INVALID');
    const startUtc = utcBoundary(from), endUtc = utcBoundary(endExclusive);
    const statements = [
      db.prepare(`UPDATE calendar_entries SET status='superseded',blocks_booking=0,updated_at=?
        WHERE space_id=? AND source='seiue' AND starts_at>=? AND starts_at<? AND status!='superseded'
          AND EXISTS (SELECT 1 FROM schedule_sources WHERE id=? AND sync_lock_token=?)`)
        .bind(now.toISOString(), locked.space_id, startUtc, endUtc, locked.id, lockToken),
      db.prepare(`INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id,source_revision,blocks_booking,updated_at)
        SELECT json_extract(value,'$.id'),json_extract(value,'$.space_id'),json_extract(value,'$.type'),json_extract(value,'$.title'),
          json_extract(value,'$.starts_at'),json_extract(value,'$.ends_at'),json_extract(value,'$.status'),json_extract(value,'$.source'),
          json_extract(value,'$.source_id'),json_extract(value,'$.source_revision'),json_extract(value,'$.blocks_booking'),?
        FROM json_each(?) WHERE EXISTS (SELECT 1 FROM schedule_sources WHERE id=? AND sync_lock_token=?)
        ON CONFLICT(space_id,source,source_id) DO UPDATE SET id=excluded.id,title=excluded.title,starts_at=excluded.starts_at,ends_at=excluded.ends_at,
          status='active',source_revision=excluded.source_revision,blocks_booking=1,updated_at=excluded.updated_at`)
        .bind(now.toISOString(), JSON.stringify(entries), locked.id, lockToken),
      db.prepare(`UPDATE schedule_sources SET coverage_start=?,coverage_end=?,data_state='valid',last_success_at=?,last_error_code=NULL,last_error_at=NULL,
        sync_lock_token=NULL,sync_lock_until=NULL,updated_at=? WHERE id=? AND sync_lock_token=?`)
        .bind(from, through, now.toISOString(), now.toISOString(), locked.id, lockToken),
      db.prepare(`INSERT INTO audit_logs (id,actor_type,actor_id,action,resource_type,resource_id,metadata_json)
        SELECT ?,'system','mac-seiue-sync','schedule.seiue_sync','schedule_source',?,? WHERE EXISTS
          (SELECT 1 FROM schedule_sources WHERE id=? AND last_success_at=? AND data_state='valid')`)
        .bind(`audit_${crypto.randomUUID()}`, locked.id, JSON.stringify({ spaceId: locked.space_id, count: entries.length, revision }), locked.id, now.toISOString()),
    ];
    await db.batch(statements);
    return { spaceId: locked.space_id, state: 'synced', entryCount: entries.length, revision };
  } catch (error) {
    const errorCode = safeErrorCode(error);
    try { await markFailure(db, locked, lockToken, errorCode, now); } catch { /* Lock expires; old calendar rows remain intact. */ }
    return { spaceId: locked.space_id, state: 'stale', errorCode };
  }
}

export async function syncDueSeiueSources(input: { db: D1; config: SeiueConfig; client?: SeiueClient; now?: Date }): Promise<SeiueSyncResult[]> {
  const { db, config, now = new Date(), client = new SeiueClient() } = input;
  const result = await db.prepare(`SELECT id,space_id,type,mode,external_place_id,data_state,last_success_at,sync_lock_token
    FROM schedule_sources WHERE type='seiue' AND mode='production' ORDER BY COALESCE(last_success_at,'') ASC,id LIMIT 200`).all<SourceRow>();
  const output: SeiueSyncResult[] = [];
  let cursor = 0;
  const workers = Array.from({ length: Math.min(8, result.results.length) }, async () => {
    while (cursor < result.results.length) {
      const source = result.results[cursor++];
      output.push(await syncSeiueSource({ db, source, client, config, now }));
    }
  });
  await Promise.all(workers);
  return output;
}
