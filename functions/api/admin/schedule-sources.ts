import { authenticateRequest, canManage, isSameOriginMutation, type AuthEnvironment } from '../../_shared/auth';
import { jsonResponse } from '../../_shared/deviceApi';

interface Context { request: Request; env: AuthEnvironment }
type SourceType = 'fixed' | 'seiue';
interface ExistingSource { id: string; type: SourceType; mode: 'demo' | 'production'; external_place_id: string | null; sync_lock_until: string | null }

export async function onRequestGet({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'SCHEDULE_SERVICE_UNAVAILABLE' }, 503);
  if (!canManage(await authenticateRequest(request, env))) return jsonResponse({ error: 'ADMIN_AUTH_REQUIRED' }, 401);
  const rows = await env.DB.prepare(`SELECT s.id,s.space_id,s.type,s.mode,s.external_place_id,s.coverage_start,s.coverage_end,s.data_state,s.last_success_at,s.last_error_code,s.last_error_at,
      p.bookable,sp.name AS space_name
    FROM schedule_sources s JOIN spaces sp ON sp.id=s.space_id LEFT JOIN space_policies p ON p.space_id=s.space_id
    WHERE sp.active=1 ORDER BY s.space_id`).all<Record<string, unknown>>();
  return jsonResponse({ sources: rows.results });
}

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  if (!env.DB?.batch) return jsonResponse({ error: 'SCHEDULE_SERVICE_UNAVAILABLE' }, 503);
  const actor = await authenticateRequest(request, env);
  if (!canManage(actor)) return jsonResponse({ error: 'ADMIN_AUTH_REQUIRED' }, 401);
  if (!isSameOriginMutation(request)) return jsonResponse({ error: 'SAME_ORIGIN_REQUIRED' }, 403);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > 4096) return jsonResponse({ error: 'PAYLOAD_TOO_LARGE' }, 413);
  let body: { spaceId?: unknown; type?: unknown; mode?: unknown; externalPlaceId?: unknown; confirmSourceSwitch?: unknown };
  try { body = JSON.parse(new TextDecoder().decode(bytes)) as typeof body; }
  catch { return jsonResponse({ error: 'INVALID_JSON' }, 400); }
  if (typeof body.spaceId !== 'string' || !/^[A-Za-z0-9._:-]{1,96}$/.test(body.spaceId) ||
      (body.type !== 'fixed' && body.type !== 'seiue') || (body.mode !== 'demo' && body.mode !== 'production') ||
      (body.confirmSourceSwitch !== undefined && typeof body.confirmSourceSwitch !== 'boolean')) return jsonResponse({ error: 'INVALID_SCHEDULE_SOURCE' }, 400);
  if (body.type === 'seiue' && (body.mode !== 'production' || typeof body.externalPlaceId !== 'string' || !/^\d{1,20}$/.test(body.externalPlaceId) || Number(body.externalPlaceId) <= 0 || !Number.isSafeInteger(Number(body.externalPlaceId)))) {
    return jsonResponse({ error: 'SEIUE_REQUIRES_PRODUCTION_PLACE_MAPPING' }, 400);
  }
  if (body.type === 'fixed' && body.externalPlaceId !== undefined && body.externalPlaceId !== null && body.externalPlaceId !== '') return jsonResponse({ error: 'FIXED_SOURCE_CANNOT_HAVE_PLACE_ID' }, 400);
  const space = await env.DB.prepare('SELECT id FROM spaces WHERE id=? AND active=1').bind(body.spaceId).first<{ id: string }>();
  if (!space) return jsonResponse({ error: 'SPACE_NOT_FOUND' }, 404);
  const existing = await env.DB.prepare('SELECT id,type,mode,external_place_id,sync_lock_until FROM schedule_sources WHERE space_id=? LIMIT 1').bind(body.spaceId).first<ExistingSource>();
  const now = new Date().toISOString();
  if (existing?.sync_lock_until && existing.sync_lock_until > now) return jsonResponse({ error: 'SCHEDULE_SYNC_IN_PROGRESS' }, 409);
  const sourceId = existing?.id ?? `${body.type}:${body.spaceId}`;
  const switching = !!existing && (existing.type !== body.type || existing.external_place_id !== (body.type === 'seiue' ? body.externalPlaceId : null) || existing.mode !== body.mode);
  if (switching && body.confirmSourceSwitch !== true) return jsonResponse({ error: 'SCHEDULE_SOURCE_SWITCH_CONFIRMATION_REQUIRED' }, 409);
  const statements = [];
  if (switching) {
    statements.push(env.DB.prepare(`UPDATE calendar_entries SET status='superseded',blocks_booking=0,updated_at=?
      WHERE space_id=? AND source IN ('fixed','seiue') AND status='active'`).bind(now, body.spaceId));
    statements.push(env.DB.prepare('DELETE FROM schedule_exceptions WHERE space_id=?').bind(body.spaceId));
    statements.push(env.DB.prepare('DELETE FROM schedule_rules WHERE space_id=?').bind(body.spaceId));
  }
  statements.push(env.DB.prepare(`INSERT INTO schedule_sources (id,space_id,type,mode,external_place_id,data_state,updated_at)
      VALUES (?,?,?,?,?,'unavailable',?)
      ON CONFLICT(space_id) DO UPDATE SET type=excluded.type,mode=excluded.mode,external_place_id=excluded.external_place_id,
        coverage_start=CASE WHEN ? THEN NULL ELSE schedule_sources.coverage_start END,
        coverage_end=CASE WHEN ? THEN NULL ELSE schedule_sources.coverage_end END,
        last_success_at=CASE WHEN ? THEN NULL ELSE schedule_sources.last_success_at END,
        data_state=CASE WHEN ? THEN 'unavailable' ELSE schedule_sources.data_state END,
        last_error_code=NULL,last_error_at=NULL,sync_lock_token=NULL,sync_lock_until=NULL,updated_at=excluded.updated_at`)
    .bind(sourceId, body.spaceId, body.type, body.mode, body.type === 'seiue' ? body.externalPlaceId : null, now,
      switching ? 1 : 0, switching ? 1 : 0, switching ? 1 : 0, switching ? 1 : 0));
  statements.push(env.DB.prepare(`INSERT INTO audit_logs (id,actor_type,actor_id,action,resource_type,resource_id,metadata_json)
      VALUES (?,'user',?,'schedule.source_configured','schedule_source',?,?)`)
    .bind(`audit_${crypto.randomUUID()}`, actor.id, sourceId, JSON.stringify({ spaceId: body.spaceId, type: body.type, mode: body.mode, externalPlaceId: body.type === 'seiue' ? body.externalPlaceId : null, switched: switching })));
  try { await env.DB.batch(statements); }
  catch { return jsonResponse({ error: 'SCHEDULE_SOURCE_ATOMIC_WRITE_FAILED' }, 409); }
  return jsonResponse({ source_id: sourceId, space_id: body.spaceId, type: body.type, mode: body.mode, data_state: switching || !existing ? 'unavailable' : existing.mode === body.mode ? undefined : 'unavailable' }, 200);
}
