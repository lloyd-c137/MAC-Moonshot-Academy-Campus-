import { authenticateRequest, canBook, type AuthEnvironment } from '../../_shared/auth';
import { jsonResponse } from '../../_shared/deviceApi';

interface Context { request: Request; env: AuthEnvironment }

export async function onRequestGet({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'BOOKING_SERVICE_UNAVAILABLE' }, 503);
  const actor = await authenticateRequest(request, env);
  if (!canBook(actor)) return jsonResponse({ error: 'VERIFIED_MEMBER_AUTH_REQUIRED' }, 401);
  const results = await env.DB.prepare(`
    SELECT b.id, b.status, b.purpose, ce.space_id, s.name AS space_name, ce.starts_at, ce.ends_at, ce.updated_at
    FROM bookings b JOIN calendar_entries ce ON ce.id=b.calendar_entry_id JOIN spaces s ON s.id=ce.space_id
    WHERE b.user_id=? ORDER BY ce.starts_at DESC LIMIT 100
  `).bind(actor.id).all<{ id: string; status: string; purpose: string | null; space_id: string; space_name: string; starts_at: string; ends_at: string; updated_at: string }>();
  return jsonResponse({ bookings: results.results });
}
