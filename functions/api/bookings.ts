import { authenticateRequest, canBook, isSameOriginMutation, type AuthEnvironment } from '../_shared/auth';
import { validateBookingRequest, type BookingPolicyRow } from '../_shared/booking';
import { jsonResponse } from '../_shared/deviceApi';

interface Context { request: Request; env: AuthEnvironment }
interface ExistingBooking { id: string; status: string; space_id: string; starts_at: string; ends_at: string }

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'BOOKING_SERVICE_UNAVAILABLE' }, 503);
  const actor = await authenticateRequest(request, env);
  if (!canBook(actor)) return jsonResponse({ error: 'VERIFIED_MEMBER_AUTH_REQUIRED' }, 401);
  if (!isSameOriginMutation(request)) return jsonResponse({ error: 'SAME_ORIGIN_REQUIRED' }, 403);
  const idempotencyKey = request.headers.get('idempotency-key')?.trim();
  if (!idempotencyKey || idempotencyKey.length > 120) return jsonResponse({ error: 'IDEMPOTENCY_KEY_REQUIRED' }, 400);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > 4096) return jsonResponse({ error: 'PAYLOAD_TOO_LARGE' }, 413);
  let body: { space_id?: unknown; starts_at?: unknown; ends_at?: unknown; purpose?: unknown };
  try { body = JSON.parse(new TextDecoder().decode(bytes)) as typeof body; }
  catch { return jsonResponse({ error: 'INVALID_JSON' }, 400); }
  if (typeof body.space_id !== 'string' || !/^[A-Za-z0-9._:-]{1,96}$/.test(body.space_id) || typeof body.starts_at !== 'string' || typeof body.ends_at !== 'string' ||
      (body.purpose !== undefined && (typeof body.purpose !== 'string' || body.purpose.length > 500))) return jsonResponse({ error: 'INVALID_BOOKING' }, 400);
  if (!env.DB.batch) return jsonResponse({ error: 'ATOMIC_BOOKING_WRITE_UNAVAILABLE' }, 503);

  const prior = await env.DB.prepare(`SELECT b.id, b.status, ce.space_id, ce.starts_at, ce.ends_at FROM bookings b JOIN calendar_entries ce ON ce.id=b.calendar_entry_id WHERE b.idempotency_key=? AND b.user_id=? LIMIT 1`)
    .bind(idempotencyKey, actor.id).first<ExistingBooking>();
  if (prior) return jsonResponse({ booking_id: prior.id, status: prior.status, space_id: prior.space_id, starts_at: prior.starts_at, ends_at: prior.ends_at, idempotent_replay: true }, 200);

  const row = await env.DB.prepare(`
    SELECT s.id, s.active, p.bookable, p.opening_hours_json, p.booking_rules_json,
      ss.data_state, ss.coverage_start, ss.coverage_end, ss.last_success_at
    FROM spaces s LEFT JOIN space_policies p ON p.space_id=s.id LEFT JOIN schedule_sources ss ON ss.space_id=s.id
    WHERE s.id=? LIMIT 1
  `).bind(body.space_id).first<BookingPolicyRow & { id: string; active: number }>();
  if (!row || !row.active) return jsonResponse({ error: 'SPACE_NOT_FOUND' }, 404);
  if (typeof body.starts_at !== 'string' || typeof body.ends_at !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(body.starts_at) ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(body.ends_at)) return jsonResponse({ error: 'INVALID_TIME_RANGE' }, 400);
  const invalid = validateBookingRequest({ startsAt: body.starts_at, endsAt: body.ends_at, policy: row });
  if (invalid) {
    const status = invalid === 'BOOKING_NOT_CONFIGURED_OR_CALENDAR_UNAVAILABLE' ? 409
      : invalid === 'SCHEDULE_COVERAGE_INCOMPLETE' || invalid === 'SCHEDULE_STALE' ? 503
        : 400;
    return jsonResponse({ error: invalid }, status);
  }

  const bookingId = `book_${crypto.randomUUID()}`;
  const calendarId = `cal_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id,blocks_booking,updated_at)
        VALUES(?,?,'booking','空间预约',?,?,'active','booking',?,1,?)`)
        .bind(calendarId, body.space_id, new Date(body.starts_at).toISOString(), new Date(body.ends_at).toISOString(), idempotencyKey, now),
      env.DB.prepare(`INSERT INTO bookings (id,calendar_entry_id,user_id,idempotency_key,purpose) VALUES(?,?,?,?,?)`)
        .bind(bookingId, calendarId, actor.id, idempotencyKey, body.purpose ?? null),
      env.DB.prepare(`INSERT INTO audit_logs (id,actor_type,actor_id,action,resource_type,resource_id,metadata_json) VALUES(?,'user',?,'booking.create','booking',?,?)`)
        .bind(`audit_${crypto.randomUUID()}`, actor.id, bookingId, JSON.stringify({ spaceId: body.space_id, startsAt: body.starts_at, endsAt: body.ends_at })),
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('SPACE_TIME_CONFLICT')) return jsonResponse({ error: 'SPACE_TIME_CONFLICT' }, 409);
    const replay = await env.DB.prepare(`SELECT b.id, b.status, ce.space_id, ce.starts_at, ce.ends_at FROM bookings b JOIN calendar_entries ce ON ce.id=b.calendar_entry_id WHERE b.idempotency_key=? AND b.user_id=? LIMIT 1`)
      .bind(idempotencyKey, actor.id).first<ExistingBooking>();
    if (replay) return jsonResponse({ booking_id: replay.id, status: replay.status, space_id: replay.space_id, starts_at: replay.starts_at, ends_at: replay.ends_at, idempotent_replay: true }, 200);
    const keyOwner = await env.DB.prepare('SELECT user_id FROM bookings WHERE idempotency_key=? LIMIT 1').bind(idempotencyKey).first<{ user_id: string }>();
    if (keyOwner && keyOwner.user_id !== actor.id) return jsonResponse({ error: 'IDEMPOTENCY_KEY_ALREADY_USED' }, 409);
    return jsonResponse({ error: 'BOOKING_WRITE_FAILED' }, 500);
  }
  return jsonResponse({ booking_id: bookingId, status: 'confirmed', space_id: body.space_id, starts_at: new Date(body.starts_at).toISOString(), ends_at: new Date(body.ends_at).toISOString(), idempotent_replay: false }, 201);
}
