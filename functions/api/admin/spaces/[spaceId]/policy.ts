import { authenticateRequest, canManage, isSameOriginMutation, type AuthEnvironment } from '../../../../_shared/auth';
import { jsonResponse } from '../../../../_shared/deviceApi';

interface Env extends AuthEnvironment { BOOKING_POLICY_APPROVED_SPACE_IDS?: string }
interface Context { request: Request; env: Env; params: { spaceId: string } }
const days = new Set(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
const validTime = (value: unknown, end = false) => typeof value === 'string' && ((end && value === '24:00') || /^([01]\d|2[0-3]):[0-5]\d$/.test(value));

function validOpeningHours(value: unknown): value is Record<string, Array<{ start: string; end: string }>> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(([day, periods]) => days.has(day) && Array.isArray(periods) && periods.length <= 8 && periods.every((period) =>
    !!period && typeof period === 'object' && validTime((period as { start?: unknown }).start) && validTime((period as { end?: unknown }).end, true) &&
    (period as { start: string }).start < (period as { end: string }).end));
}
function validRules(value: unknown): value is { slot_minutes: number; min_duration_minutes: number; max_duration_minutes: number; max_advance_days: number; freshness_minutes: number } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  const values = ['slot_minutes','min_duration_minutes','max_duration_minutes','max_advance_days','freshness_minutes'].map((key) => row[key]);
  if (!values.every((v) => typeof v === 'number' && Number.isInteger(v))) return false;
  const [slot, min, max, advance, freshness] = values as number[];
  return slot > 0 && min >= slot && min % slot === 0 && max >= min && max % slot === 0 && advance >= 0 && advance <= 60 && freshness > 0 && freshness <= 1440;
}

export async function onRequestGet({ request, env, params }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'POLICY_SERVICE_UNAVAILABLE' }, 503);
  if (!canManage(await authenticateRequest(request, env))) return jsonResponse({ error: 'ADMIN_AUTH_REQUIRED' }, 401);
  const row = await env.DB.prepare(`SELECT p.space_id,p.bookable,p.opening_hours_json,p.booking_rules_json,p.capabilities_json,p.updated_at
    FROM space_policies p JOIN spaces s ON s.id=p.space_id WHERE p.space_id=? AND s.active=1 LIMIT 1`).bind(params.spaceId).first<{
      space_id: string; bookable: number; opening_hours_json: string | null; booking_rules_json: string | null; capabilities_json: string; updated_at: string;
    }>();
  if (!row) return jsonResponse({ error: 'SPACE_POLICY_NOT_FOUND' }, 404);
  return jsonResponse({ ...row, opening_hours: row.opening_hours_json ? JSON.parse(row.opening_hours_json) : null, booking_rules: row.booking_rules_json ? JSON.parse(row.booking_rules_json) : null });
}

export async function onRequestPost({ request, env, params }: Context): Promise<Response> {
  if (!env.DB?.batch) return jsonResponse({ error: 'POLICY_SERVICE_UNAVAILABLE' }, 503);
  const actor = await authenticateRequest(request, env);
  if (!canManage(actor)) return jsonResponse({ error: 'ADMIN_AUTH_REQUIRED' }, 401);
  if (!isSameOriginMutation(request)) return jsonResponse({ error: 'SAME_ORIGIN_REQUIRED' }, 403);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > 8192) return jsonResponse({ error: 'PAYLOAD_TOO_LARGE' }, 413);
  let body: { bookable?: unknown; openingHours?: unknown; bookingRules?: unknown };
  try { body = JSON.parse(new TextDecoder().decode(bytes)) as typeof body; }
  catch { return jsonResponse({ error: 'INVALID_JSON' }, 400); }
  if (typeof body.bookable !== 'boolean' || !validOpeningHours(body.openingHours) || !validRules(body.bookingRules)) return jsonResponse({ error: 'INVALID_BOOKING_POLICY' }, 400);
  const approvedSpaces = new Set((env.BOOKING_POLICY_APPROVED_SPACE_IDS ?? '').split(',').map((item) => item.trim()).filter(Boolean));
  if (body.bookable && !approvedSpaces.has(params.spaceId)) return jsonResponse({ error: 'SCHOOL_POLICY_APPROVAL_REQUIRED' }, 409);
  const exists = await env.DB.prepare('SELECT id FROM spaces WHERE id=? AND active=1').bind(params.spaceId).first<{ id: string }>();
  if (!exists) return jsonResponse({ error: 'SPACE_NOT_FOUND' }, 404);
  const now = new Date().toISOString();
  const openingHours = JSON.stringify(body.openingHours), rules = JSON.stringify(body.bookingRules);
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO space_policies (space_id,bookable,opening_hours_json,booking_rules_json,updated_at) VALUES(?,?,?,?,?)
        ON CONFLICT(space_id) DO UPDATE SET bookable=excluded.bookable,opening_hours_json=excluded.opening_hours_json,booking_rules_json=excluded.booking_rules_json,updated_at=excluded.updated_at`)
        .bind(params.spaceId, body.bookable ? 1 : 0, openingHours, rules, now),
      env.DB.prepare(`INSERT INTO audit_logs (id,actor_type,actor_id,action,resource_type,resource_id,metadata_json) VALUES(?,'user',?,'space.booking_policy_updated','space_policy',?,?)`)
        .bind(`audit_${crypto.randomUUID()}`, actor.id, params.spaceId, JSON.stringify({ bookable: body.bookable, openingHours, rules })),
    ]);
  } catch { return jsonResponse({ error: 'POLICY_ATOMIC_WRITE_FAILED' }, 409); }
  return jsonResponse({ space_id: params.spaceId, bookable: body.bookable, updated_at: now });
}
