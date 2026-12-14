import { authenticateRequest, canManage, type AuthEnvironment } from '../../_shared/auth';
import { jsonResponse } from '../../_shared/deviceApi';

interface Context { request: Request; env: AuthEnvironment }
interface BookingAdminRow { id: string; user_id: string; display_name: string | null; space_id: string; title: string; starts_at: string; ends_at: string; status: string; purpose: string | null; created_at: string; cancelled_at: string | null }

export async function onRequestGet({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'BOOKING_SERVICE_UNAVAILABLE' }, 503);
  if (!canManage(await authenticateRequest(request, env))) return jsonResponse({ error: 'ADMIN_AUTH_REQUIRED' }, 401);
  const status = new URL(request.url).searchParams.get('status');
  if (status && !['confirmed','cancelled','conflict'].includes(status)) return jsonResponse({ error: 'INVALID_BOOKING_STATUS' }, 400);
  const result = await env.DB.prepare(`SELECT b.id,b.user_id,u.display_name,ce.space_id,ce.title,ce.starts_at,ce.ends_at,b.status,b.purpose,b.created_at,b.cancelled_at
    FROM bookings b JOIN users u ON u.id=b.user_id JOIN calendar_entries ce ON ce.id=b.calendar_entry_id
    WHERE (? IS NULL OR b.status=?) ORDER BY ce.starts_at DESC LIMIT 200`).bind(status, status).all<BookingAdminRow>();
  return jsonResponse({ bookings: result.results });
}
