import { authenticateRequest, canManage, isSameOriginMutation, type AuthEnvironment } from '../../../_shared/auth';
import { jsonResponse } from '../../../_shared/deviceApi';

interface Context { request: Request; env: AuthEnvironment; params: { id: string } }

export async function onRequestPatch({ request, env, params }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'CALENDAR_UNAVAILABLE' }, 503);
  const actor = await authenticateRequest(request, env);
  if (!canManage(actor)) return jsonResponse({ error: 'ADMIN_AUTH_REQUIRED' }, 401);
  if (!isSameOriginMutation(request)) return jsonResponse({ error: 'SAME_ORIGIN_REQUIRED' }, 403);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > 1024) return jsonResponse({ error: 'PAYLOAD_TOO_LARGE' }, 413);
  let body: { status?: unknown };
  try { body = JSON.parse(new TextDecoder().decode(bytes)) as typeof body; }
  catch { return jsonResponse({ error: 'INVALID_JSON' }, 400); }
  if (body.status !== 'cancelled') return jsonResponse({ error: 'ONLY_CANCELLATION_IS_SUPPORTED' }, 400);
  if (!env.DB.batch) return jsonResponse({ error: 'ATOMIC_CALENDAR_WRITE_UNAVAILABLE' }, 503);
  const entry = await env.DB.prepare(`SELECT ce.id, ce.status FROM events e JOIN calendar_entries ce ON ce.id=e.calendar_entry_id WHERE e.id=?`)
    .bind(params.id).first<{ id: string; status: string }>();
  if (!entry) return jsonResponse({ error: 'EVENT_NOT_FOUND' }, 404);
  if (entry.status === 'cancelled') return jsonResponse({ id: params.id, status: 'cancelled', idempotent_replay: true });
  const now = new Date().toISOString();
  try {
    await env.DB.batch([
      env.DB.prepare(`UPDATE calendar_entries SET status='cancelled', updated_at=? WHERE id=? AND status='active'`).bind(now, entry.id),
      env.DB.prepare(`INSERT INTO audit_logs (id,actor_type,actor_id,action,resource_type,resource_id,metadata_json) VALUES(?,'user',?,'event.cancel','event',?,'{}')`)
        .bind(`audit_${crypto.randomUUID()}`, actor.id, params.id),
    ]);
  } catch { return jsonResponse({ error: 'EVENT_CANCEL_FAILED' }, 500); }
  return jsonResponse({ id: params.id, status: 'cancelled', idempotent_replay: false });
}
