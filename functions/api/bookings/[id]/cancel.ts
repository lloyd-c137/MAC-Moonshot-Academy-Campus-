import { authenticateRequest, canBook, canManage, isSameOriginMutation, type AuthEnvironment } from '../../../_shared/auth';
import { jsonResponse } from '../../../_shared/deviceApi';

interface Context { request: Request; env: AuthEnvironment; params: { id: string } }
interface BookingRow { id: string; user_id: string; calendar_entry_id: string; status: string; ends_at: string }

export async function onRequestPost({ request, env, params }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'BOOKING_SERVICE_UNAVAILABLE' }, 503);
  const actor = await authenticateRequest(request, env);
  if (!canBook(actor)) return jsonResponse({ error: 'VERIFIED_MEMBER_AUTH_REQUIRED' }, 401);
  if (!isSameOriginMutation(request)) return jsonResponse({ error: 'SAME_ORIGIN_REQUIRED' }, 403);
  if (!env.DB.batch) return jsonResponse({ error: 'ATOMIC_BOOKING_WRITE_UNAVAILABLE' }, 503);
  const booking = await env.DB.prepare(`SELECT b.id,b.user_id,b.calendar_entry_id,b.status,ce.ends_at FROM bookings b JOIN calendar_entries ce ON ce.id=b.calendar_entry_id WHERE b.id=? LIMIT 1`)
    .bind(params.id).first<BookingRow>();
  if (!booking) return jsonResponse({ error: 'BOOKING_NOT_FOUND' }, 404);
  if (booking.user_id !== actor.id && !canManage(actor)) return jsonResponse({ error: 'BOOKING_OWNER_REQUIRED' }, 403);
  if (booking.status === 'cancelled') return jsonResponse({ booking_id: booking.id, status: 'cancelled', idempotent_replay: true });
  if (Date.parse(booking.ends_at) <= Date.now()) return jsonResponse({ error: 'BOOKING_ALREADY_ENDED' }, 409);
  const now = new Date().toISOString();
  try {
    await env.DB.batch([
      env.DB.prepare(`UPDATE bookings SET status='cancelled',cancelled_at=? WHERE id=? AND status IN ('confirmed','conflict') AND (?=1 OR user_id=?)`)
        .bind(now, booking.id, canManage(actor) ? 1 : 0, actor.id),
      env.DB.prepare(`UPDATE calendar_entries SET status='cancelled',updated_at=? WHERE id=? AND EXISTS (SELECT 1 FROM bookings WHERE id=? AND status='cancelled')`)
        .bind(now, booking.calendar_entry_id, booking.id),
      env.DB.prepare(`INSERT INTO audit_logs (id,actor_type,actor_id,action,resource_type,resource_id,metadata_json) VALUES(?,'user',?,'booking.cancel','booking',?,?)`)
        .bind(`audit_${crypto.randomUUID()}`, actor.id, booking.id, JSON.stringify({ ownerId: booking.user_id })),
    ]);
  } catch { return jsonResponse({ error: 'BOOKING_CANCEL_FAILED' }, 500); }
  return jsonResponse({ booking_id: booking.id, status: 'cancelled', idempotent_replay: false });
}
