import { authenticateRequest, canManage, isSameOriginMutation, type AuthEnvironment } from '../../../_shared/auth';
import { buildFixedScheduleImportPlan, fixedScheduleWriteStatements } from '../../../_shared/fixedScheduleImport';
import { jsonResponse } from '../../../_shared/deviceApi';
import type { FixedScheduleDocument } from '../../../../src/features/tab/calendar';

interface Context { request: Request; env: AuthEnvironment }
interface ExistingSource { id: string; type: string }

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

  const statements = fixedScheduleWriteStatements(env.DB, plan, actor.id, new Date().toISOString());
  try {
    await env.DB.batch(statements);
  } catch {
    return jsonResponse({ error: 'SCHEDULE_IMPORT_ATOMIC_WRITE_FAILED' }, 409);
  }
  return jsonResponse({
    ...preview,
    source_id: plan.sourceId,
  }, 201);
}
