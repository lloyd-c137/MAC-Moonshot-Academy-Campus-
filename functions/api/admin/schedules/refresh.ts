import { authenticateRequest, canManage, isSameOriginMutation, type AuthEnvironment } from '../../../_shared/auth';
import { fixedScheduleDocumentFromDatabase, buildFixedScheduleImportPlan, fixedScheduleWriteStatements, type StoredFixedScheduleSource } from '../../../_shared/fixedScheduleImport';
import { jsonResponse, shanghaiDate } from '../../../_shared/deviceApi';

interface Context { request: Request; env: AuthEnvironment }
interface StoredRule { id: string; source_record_id: string | null; weekday: number; week_pattern: 'every' | 'odd' | 'even'; starts_on: string; ends_on: string; starts_at: string; ends_at: string; title: string }
interface StoredException { id: string; source_record_id: string | null; rule_source_record_id: string | null; original_date: string; exception_type: 'cancel' | 'move' | 'replace' | 'add'; starts_at: string | null; ends_at: string | null; title: string | null; destination_space_id: string | null }
interface SourceRow extends StoredFixedScheduleSource { last_success_at: string | null }

const DAY_MS = 86_400_000;
const addDays = (date: string, count: number) => new Date(Date.parse(`${date}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'SCHEDULE_SERVICE_UNAVAILABLE' }, 503);
  const actor = await authenticateRequest(request, env);
  if (!canManage(actor)) return jsonResponse({ error: 'ADMIN_AUTH_REQUIRED' }, 401);
  if (!isSameOriginMutation(request)) return jsonResponse({ error: 'SAME_ORIGIN_REQUIRED' }, 403);
  if (!env.DB.batch) return jsonResponse({ error: 'ATOMIC_SCHEDULE_REFRESH_UNAVAILABLE' }, 503);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > 2048) return jsonResponse({ error: 'PAYLOAD_TOO_LARGE' }, 413);
  let body: { roomId?: unknown; from?: unknown; days?: unknown };
  try { body = JSON.parse(new TextDecoder().decode(bytes)) as typeof body; }
  catch { return jsonResponse({ error: 'INVALID_JSON' }, 400); }
  if (typeof body.roomId !== 'string' || !/^[A-Za-z0-9._:-]{1,96}$/.test(body.roomId) ||
      (body.from !== undefined && (typeof body.from !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.from))) ||
      (body.days !== undefined && (!Number.isInteger(body.days) || typeof body.days !== 'number' || body.days < 1 || body.days > 31))) {
    return jsonResponse({ error: 'INVALID_REFRESH_REQUEST' }, 400);
  }

  const source = await env.DB.prepare(`SELECT id,space_id,mode,data_state,valid_from,valid_through,week_anchor,anchor_week_pattern,last_success_at
    FROM schedule_sources WHERE space_id=? AND type='fixed' LIMIT 1`).bind(body.roomId).first<SourceRow>();
  if (!source) return jsonResponse({ error: 'FIXED_SCHEDULE_SOURCE_NOT_FOUND' }, 404);
  let from = body.from ?? shanghaiDate();
  if (source.valid_from && from < source.valid_from) from = source.valid_from;
  if (!source.valid_through || from > source.valid_through) return jsonResponse({ error: 'FIXED_SCHEDULE_SOURCE_EXPIRED' }, 409);
  const days = Math.min(typeof body.days === 'number' ? body.days : 31,
    Math.floor((Date.parse(`${source.valid_through}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1);

  const [rules, exceptions] = await Promise.all([
    env.DB.prepare(`SELECT id,source_record_id,weekday,week_pattern,starts_on,ends_on,starts_at,ends_at,title FROM schedule_rules WHERE source_id=? AND space_id=? ORDER BY id`)
      .bind(source.id, source.space_id).all<StoredRule>(),
    env.DB.prepare(`SELECT id,source_record_id,rule_source_record_id,original_date,exception_type,starts_at,ends_at,title,destination_space_id FROM schedule_exceptions WHERE source_id=? AND space_id=? ORDER BY id`)
      .bind(source.id, source.space_id).all<StoredException>(),
  ]);
  let plan;
  try {
    const document = fixedScheduleDocumentFromDatabase({ source, rules: rules.results, exceptions: exceptions.results });
    plan = await buildFixedScheduleImportPlan({ document, roomId: source.space_id, from, days, sourceId: source.id });
  } catch (error) {
    return jsonResponse({ error: error instanceof Error ? error.message : 'FIXED_SCHEDULE_REHYDRATION_FAILED' }, 409);
  }

  const now = new Date().toISOString();
  try {
    await env.DB.batch(fixedScheduleWriteStatements(env.DB, plan, actor.id, now, { replaceDefinitions: false, action: 'schedule.fixed_refresh' }));
  } catch {
    return jsonResponse({ error: 'SCHEDULE_REFRESH_ATOMIC_WRITE_FAILED' }, 409);
  }
  return jsonResponse({
    room_id: plan.roomId,
    source_revision: plan.sourceRevision,
    coverage: { start: plan.from, end: plan.through },
    materialized_entry_count: plan.entries.length,
    data_state: plan.dataState,
    refreshed_at: now,
  });
}
