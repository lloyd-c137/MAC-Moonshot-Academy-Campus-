import { authenticateRequest, canManage, isSameOriginMutation, type AuthEnvironment } from '../_shared/auth';
import { jsonResponse } from '../_shared/deviceApi';

interface Context { request: Request; env: AuthEnvironment }
interface EventRow { id: string; space_id: string; title: string; description: string | null; starts_at: string; ends_at: string; visibility: string; status: string }

function isoTimestamp(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));
}

export async function onRequestGet({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'CALENDAR_UNAVAILABLE' }, 503);
  const actor = await authenticateRequest(request, env);
  const isAdmin = canManage(actor);
  const member = actor?.type === 'user';
  const now = new Date().toISOString();
  const results = await env.DB.prepare(`
    SELECT e.id, ce.space_id, ce.title, e.description, ce.starts_at, ce.ends_at, e.visibility, ce.status
    FROM events e JOIN calendar_entries ce ON ce.id=e.calendar_entry_id
    WHERE ce.status='active' AND ce.ends_at > ?
      AND (e.visibility='public' OR (?=1 AND e.visibility='campus') OR ?=1 OR e.organizer_user_id=?)
    ORDER BY ce.starts_at LIMIT 100
  `).bind(now, member ? 1 : 0, isAdmin ? 1 : 0, actor?.type === 'user' ? actor.id : '').all<EventRow>();
  return jsonResponse({ events: results.results });
}

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'CALENDAR_UNAVAILABLE' }, 503);
  const actor = await authenticateRequest(request, env);
  if (!canManage(actor)) return jsonResponse({ error: 'ADMIN_AUTH_REQUIRED' }, 401);
  if (!isSameOriginMutation(request)) return jsonResponse({ error: 'SAME_ORIGIN_REQUIRED' }, 403);
  const idem = request.headers.get('idempotency-key')?.trim();
  if (!idem || idem.length > 120) return jsonResponse({ error: 'IDEMPOTENCY_KEY_REQUIRED' }, 400);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > 8192) return jsonResponse({ error: 'PAYLOAD_TOO_LARGE' }, 413);
  let body: { space_id?: unknown; title?: unknown; description?: unknown; starts_at?: unknown; ends_at?: unknown; visibility?: unknown };
  try { body = JSON.parse(new TextDecoder().decode(bytes)) as typeof body; }
  catch { return jsonResponse({ error: 'INVALID_JSON' }, 400); }
  if (typeof body.space_id !== 'string' || !/^[A-Za-z0-9._:-]{1,96}$/.test(body.space_id) || typeof body.title !== 'string' || !body.title.trim() || body.title.length > 180 ||
      (body.description !== undefined && (typeof body.description !== 'string' || body.description.length > 4000)) || !isoTimestamp(body.starts_at) || !isoTimestamp(body.ends_at) || Date.parse(body.starts_at) >= Date.parse(body.ends_at) ||
      !['public', 'campus', 'private'].includes(String(body.visibility ?? 'public'))) return jsonResponse({ error: 'INVALID_EVENT' }, 400);
  if (!env.DB.batch) return jsonResponse({ error: 'ATOMIC_CALENDAR_WRITE_UNAVAILABLE' }, 503);

  const existing = await env.DB.prepare(`SELECT e.id, ce.space_id FROM events e JOIN calendar_entries ce ON ce.id=e.calendar_entry_id WHERE ce.source='manual-event' AND ce.source_id=? AND e.organizer_user_id=? LIMIT 1`)
    .bind(idem, actor.id).first<{ id: string; space_id: string }>();
  if (existing) return jsonResponse({ id: existing.id, space_id: existing.space_id, idempotent_replay: true }, 200);
  const space = await env.DB.prepare('SELECT id FROM spaces WHERE id=? AND active=1').bind(body.space_id).first<{ id: string }>();
  if (!space) return jsonResponse({ error: 'SPACE_NOT_FOUND' }, 404);

  const id = `evt_${crypto.randomUUID()}`;
  const calendarId = `cal_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id,blocks_booking,updated_at)
        VALUES(?,?,'event',?,?,?,'active','manual-event',?,1,?)`).bind(calendarId, body.space_id, body.title.trim(), new Date(body.starts_at).toISOString(), new Date(body.ends_at).toISOString(), idem, now),
      env.DB.prepare(`INSERT INTO events (id,calendar_entry_id,organizer_user_id,description,visibility) VALUES(?,?,?,?,?)`)
        .bind(id, calendarId, actor.id, body.description ?? null, body.visibility ?? 'public'),
      env.DB.prepare(`INSERT INTO audit_logs (id,actor_type,actor_id,action,resource_type,resource_id,metadata_json) VALUES(?,'user',?,'event.create','event',?,?)`)
        .bind(`audit_${crypto.randomUUID()}`, actor.id, id, JSON.stringify({ spaceId: body.space_id, source: 'manual-event' })),
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('SPACE_TIME_CONFLICT')) return jsonResponse({ error: 'SPACE_TIME_CONFLICT' }, 409);
    const replay = await env.DB.prepare(`SELECT e.id, ce.space_id FROM events e JOIN calendar_entries ce ON ce.id=e.calendar_entry_id WHERE ce.source='manual-event' AND ce.source_id=? AND e.organizer_user_id=? LIMIT 1`)
      .bind(idem, actor.id).first<{ id: string; space_id: string }>();
    if (replay) return jsonResponse({ id: replay.id, space_id: replay.space_id, idempotent_replay: true }, 200);
    return jsonResponse({ error: 'EVENT_WRITE_FAILED' }, 500);
  }
  return jsonResponse({ id, space_id: body.space_id, status: 'active', idempotent_replay: false }, 201);
}
