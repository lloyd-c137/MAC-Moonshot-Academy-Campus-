import { authenticateRequest, canReadSpace, type AuthEnvironment } from '../../../_shared/auth';
import { jsonResponse, nextDate, shanghaiDate } from '../../../_shared/deviceApi';
import { buildSpaceSnapshot, type SpaceCalendarEntry, type SpaceScheduleSource } from '../../../../src/features/tab/spaceSnapshot';

interface Context { request: Request; env: AuthEnvironment; params: { id: string } }
interface SpaceRow { id: string; name: string; active: number; public_readable: number }
interface SourceRow extends SpaceScheduleSource {}
interface EntryRow extends SpaceCalendarEntry {}

export async function onRequestGet({ request, env, params }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'CALENDAR_UNAVAILABLE' }, 503);
  if (!/^[A-Za-z0-9._:-]{1,96}$/.test(params.id)) return jsonResponse({ error: 'SPACE_NOT_FOUND' }, 404);
  const actor = await authenticateRequest(request, env);
  const space = await env.DB.prepare('SELECT id,name,active,public_readable FROM spaces WHERE id=? LIMIT 1').bind(params.id).first<SpaceRow>();
  if (!space || !canReadSpace(actor, params.id, Boolean(space.public_readable), Boolean(space.active))) return jsonResponse({ error: 'SPACE_NOT_FOUND' }, 404);
  const now = new Date();
  const date = shanghaiDate(now);
  const from = `${date}T00:00:00+08:00`;
  const until = `${nextDate(date)}T00:00:00+08:00`;
  const [source, entries] = await Promise.all([
    env.DB.prepare(`SELECT type,mode,data_state,coverage_start,coverage_end,last_success_at FROM schedule_sources WHERE space_id=? LIMIT 1`)
      .bind(params.id).first<SourceRow>(),
    env.DB.prepare(`
      SELECT ce.id,ce.space_id,ce.type,ce.title,ce.starts_at,ce.ends_at,ce.status,ce.blocks_booking,
        e.visibility,e.organizer_user_id
      FROM calendar_entries ce LEFT JOIN events e ON e.calendar_entry_id=ce.id
      WHERE ce.space_id=? AND ce.starts_at < ? AND ce.ends_at > ? AND ce.status <> 'superseded'
      ORDER BY ce.starts_at
    `).bind(params.id, until, from).all<EntryRow>(),
  ]);
  const snapshot = buildSpaceSnapshot({
    spaceId: space.id,
    spaceName: space.name,
    now,
    source: source ?? null,
    entries: entries.results,
    viewer: actor?.type === 'user' ? { userId: actor.id, admin: actor.role === 'admin' } : {},
  });
  return jsonResponse(snapshot);
}
