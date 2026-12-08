import { authenticateRequest, canManage, isSameOriginMutation, type AuthEnvironment } from '../../../_shared/auth';
import { buildFixedScheduleImportPlan } from '../../../_shared/fixedScheduleImport';
import { jsonResponse } from '../../../_shared/deviceApi';
import type { FixedScheduleDocument } from '../../../../src/features/tab/calendar';

interface Context { request: Request; env: AuthEnvironment }
interface ExistingSource { id: string; type: string }

const isoStart = (date: string) => new Date(`${date}T00:00:00+08:00`).toISOString();
const isoEndExclusive = (date: string) => new Date(Date.parse(`${date}T00:00:00+08:00`) + 86_400_000).toISOString();

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'SCHEDULE_SERVICE_UNAVAILABLE' }, 503);
  const actor = await authenticateRequest(request, env);
  if (!canManage(actor)) return jsonResponse({ error: 'ADMIN_AUTH_REQUIRED' }, 401);
  if (!isSameOriginMutation(request)) return jsonResponse({ error: 'SAME_ORIGIN_REQUIRED' }, 403);
  if (!env.DB.batch) return jsonResponse({ error: 'ATOMIC_SCHEDULE_IMPORT_UNAVAILABLE' }, 503);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > 262_144) return jsonResponse({ error: 'PAYLOAD_TOO_LARGE' }, 413);

  let body: { roomId?: unknown; from?: unknown; days?: unknown; document?: unknown; preview?: unknown; confirmRevision?: unknown };
  try { body = JSON.parse(new TextDecoder().decode(bytes)) as typeof body; }
  catch { return jsonResponse({ error: 'INVALID_JSON' }, 400); }
  if (typeof body.roomId !== 'string' || !/^[A-Za-z0-9._:-]{1,96}$/.test(body.roomId) || typeof body.from !== 'string' || !Number.isInteger(body.days) || typeof body.days !== 'number' || !body.document || typeof body.document !== 'object' || (body.preview !== undefined && typeof body.preview !== 'boolean') || (body.confirmRevision !== undefined && typeof body.confirmRevision !== 'string')) {
    return jsonResponse({ error: 'INVALID_IMPORT_REQUEST' }, 400);
  }

  const space = await env.DB.prepare('SELECT id FROM spaces WHERE id=? AND active=1').bind(body.roomId).first<{ id: string }>();
  if (!space) return jsonResponse({ error: 'SPACE_NOT_FOUND' }, 404);
  const currentSource = await env.DB.prepare('SELECT id,type FROM schedule_sources WHERE space_id=? LIMIT 1').bind(body.roomId).first<ExistingSource>();
  if (currentSource && currentSource.type !== 'fixed') return jsonResponse({ error: 'SCHEDULE_SOURCE_SWITCH_REQUIRES_EXPLICIT_ADMIN_FLOW' }, 409);

  let plan;
  try {
    plan = await buildFixedScheduleImportPlan({
      document: body.document as FixedScheduleDocument,
      roomId: body.roomId,
      from: body.from,
      days: body.days,
      sourceId: currentSource?.id ?? `fixed:${body.roomId}`,
    });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'INVALID_SCHEDULE_DOCUMENT';
    return jsonResponse({ error: code }, 400);
  }

  const overlaps = await env.DB.prepare(`
    SELECT DISTINCT ce.id,ce.space_id,ce.type,ce.title,ce.starts_at,ce.ends_at
    FROM calendar_entries ce JOIN json_each(?) planned ON json_extract(planned.value,'$.space_id')=ce.space_id
    WHERE ce.status='active' AND ce.blocks_booking=1
      AND NOT (ce.source='fixed' AND ce.source_id LIKE ?)
      AND ce.starts_at<json_extract(planned.value,'$.ends_at') AND ce.ends_at>json_extract(planned.value,'$.starts_at')
    ORDER BY ce.starts_at LIMIT 100
  `).bind(JSON.stringify(plan.entries), `${plan.sourceId}:%`).all<{ id: string; space_id: string; type: string; title: string; starts_at: string; ends_at: string }>();
  const preview = {
    import_revision: plan.importRevision,
    source_revision: plan.sourceRevision,
    room_id: plan.roomId,
    coverage: { start: plan.from, end: plan.through },
    materialized_entry_count: plan.entries.length,
    rule_count: plan.rules.length,
    exception_count: plan.exceptions.length,
    affected_rooms: plan.affectedRooms,
    data_state: plan.dataState,
    calendar_conflicts: overlaps.results,
  };
  if (body.preview === true) return jsonResponse({ preview_only: true, ...preview });
  if (typeof body.confirmRevision !== 'string') return jsonResponse({ error: 'SCHEDULE_IMPORT_PREVIEW_REQUIRED', preview }, 428);
  if (body.confirmRevision !== plan.importRevision) return jsonResponse({ error: 'SCHEDULE_IMPORT_PREVIEW_STALE', preview }, 409);

  const now = new Date().toISOString();
  const source = env.DB.prepare(`
    INSERT INTO schedule_sources (id,space_id,type,mode,coverage_start,coverage_end,data_state,last_success_at,updated_at,valid_from,valid_through,week_anchor,anchor_week_pattern)
    VALUES (?,?,'fixed',?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(space_id) DO UPDATE SET type='fixed',mode=excluded.mode,coverage_start=excluded.coverage_start,
      coverage_end=excluded.coverage_end,data_state=excluded.data_state,last_success_at=excluded.last_success_at,updated_at=excluded.updated_at,
      valid_from=excluded.valid_from,valid_through=excluded.valid_through,week_anchor=excluded.week_anchor,anchor_week_pattern=excluded.anchor_week_pattern
  `).bind(plan.sourceId, plan.roomId, plan.mode, plan.from, plan.through, plan.dataState, now, now,
    (body.document as FixedScheduleDocument).validFrom, (body.document as FixedScheduleDocument).validThrough,
    (body.document as FixedScheduleDocument).weekAnchor, (body.document as FixedScheduleDocument).anchorWeekPattern);
  const clearExceptions = env.DB.prepare('DELETE FROM schedule_exceptions WHERE source_id=? AND space_id=?').bind(plan.sourceId, plan.roomId);
  const clearRules = env.DB.prepare('DELETE FROM schedule_rules WHERE source_id=? AND space_id=?').bind(plan.sourceId, plan.roomId);
  const rules = env.DB.prepare(`
    INSERT INTO schedule_rules (id,space_id,source_id,source_record_id,weekday,week_pattern,starts_on,ends_on,starts_at,ends_at,title,status)
    SELECT json_extract(value,'$.id'),json_extract(value,'$.space_id'),json_extract(value,'$.source_id'),json_extract(value,'$.source_record_id'),
      json_extract(value,'$.weekday'),json_extract(value,'$.week_pattern'),json_extract(value,'$.starts_on'),json_extract(value,'$.ends_on'),
      json_extract(value,'$.starts_at'),json_extract(value,'$.ends_at'),json_extract(value,'$.title'),json_extract(value,'$.status')
    FROM json_each(?)
  `).bind(JSON.stringify(plan.rules));
  const exceptions = env.DB.prepare(`
    INSERT INTO schedule_exceptions (id,space_id,source_id,source_record_id,original_date,exception_type,starts_at,ends_at,title,destination_space_id,reason)
    SELECT json_extract(value,'$.id'),json_extract(value,'$.space_id'),json_extract(value,'$.source_id'),json_extract(value,'$.source_record_id'),
      json_extract(value,'$.original_date'),json_extract(value,'$.exception_type'),json_extract(value,'$.starts_at'),json_extract(value,'$.ends_at'),
      json_extract(value,'$.title'),json_extract(value,'$.destination_space_id'),json_extract(value,'$.reason')
    FROM json_each(?)
  `).bind(JSON.stringify(plan.exceptions));
  const supersede = env.DB.prepare(`
    UPDATE calendar_entries SET status='superseded',updated_at=?
    WHERE source='fixed' AND source_id LIKE ? AND starts_at>=? AND starts_at<? AND status<>'superseded'
      AND NOT EXISTS (SELECT 1 FROM json_each(?) next WHERE json_extract(next.value,'$.source_id')=calendar_entries.source_id)
  `).bind(now, `${plan.sourceId}:%`, isoStart(plan.from), isoEndExclusive(plan.through), JSON.stringify(plan.entries));
  const entries = env.DB.prepare(`
    INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id,source_revision,blocks_booking,updated_at)
    SELECT json_extract(value,'$.id'),json_extract(value,'$.space_id'),json_extract(value,'$.type'),json_extract(value,'$.title'),
      json_extract(value,'$.starts_at'),json_extract(value,'$.ends_at'),json_extract(value,'$.status'),json_extract(value,'$.source'),
      json_extract(value,'$.source_id'),json_extract(value,'$.source_revision'),json_extract(value,'$.blocks_booking'),?
    FROM json_each(?) WHERE 1
    ON CONFLICT(space_id,source,source_id) DO UPDATE SET id=excluded.id,title=excluded.title,starts_at=excluded.starts_at,
      ends_at=excluded.ends_at,status=excluded.status,source_revision=excluded.source_revision,blocks_booking=excluded.blocks_booking,updated_at=excluded.updated_at
    WHERE calendar_entries.id<>excluded.id OR calendar_entries.title<>excluded.title OR calendar_entries.starts_at<>excluded.starts_at
      OR calendar_entries.ends_at<>excluded.ends_at OR calendar_entries.status<>excluded.status
      OR calendar_entries.source_revision IS NOT excluded.source_revision OR calendar_entries.blocks_booking<>excluded.blocks_booking
  `).bind(now, JSON.stringify(plan.entries));
  const audit = env.DB.prepare(`
    INSERT INTO audit_logs (id,actor_type,actor_id,action,resource_type,resource_id,metadata_json)
    VALUES (?,'user',?,'schedule.fixed_import','schedule_source',?,?)
  `).bind(`audit_${crypto.randomUUID()}`, actor.id, plan.sourceId, JSON.stringify({ revision: plan.sourceRevision, from: plan.from, through: plan.through, entries: plan.entries.length }));

  try {
    await env.DB.batch([source, clearExceptions, clearRules, rules, exceptions, supersede, entries, audit]);
  } catch {
    return jsonResponse({ error: 'SCHEDULE_IMPORT_ATOMIC_WRITE_FAILED' }, 409);
  }
  return jsonResponse({
    ...preview,
    source_id: plan.sourceId,
  }, 201);
}
