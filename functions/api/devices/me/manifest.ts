import { validateDeviceManifest, type DeviceManifest } from '../../../../src/features/tab/device/manifest';
import { boundDevice, jsonResponse, nextDate, shanghaiDate, type DeviceApiEnvironment } from '../../../_shared/deviceApi';
import { ensureDeviceFrameTimeline } from '../../../_shared/deviceFrameProducer';
import type { SpaceCalendarEntry, SpaceScheduleSource } from '../../../../src/features/tab/spaceSnapshot';
import type { DisplayProfile } from '../../../../src/features/tab/display/profiles';

interface Context { request: Request; env: DeviceApiEnvironment }
interface SpaceRow { id: string; name: string }

export async function onRequestGet({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'DEVICE_SERVICE_UNAVAILABLE' }, 503);
  const actor = await boundDevice(request, env);
  if (!actor) return jsonResponse({ error: 'DEVICE_AUTH_OR_BINDING_REQUIRED' }, 401);
  if (!env.FRAMES?.put || !env.DISPLAY_FONT_OBJECT_KEY || !env.DISPLAY_FONT_FAMILY || !env.DB.batch) return jsonResponse({ error: 'FRAME_RENDERING_UNAVAILABLE' }, 503);
  const date = shanghaiDate();
  const from = `${date}T00:00:00+08:00`;
  const until = `${nextDate(date)}T00:00:00+08:00`;
  const [space, source, entries] = await Promise.all([
    env.DB.prepare(`SELECT s.id,s.name FROM spaces s JOIN device_bindings b ON b.space_id=s.id AND b.device_id=? AND b.revoked_at IS NULL JOIN devices d ON d.id=b.device_id AND d.state='active' WHERE s.id=? LIMIT 1`)
      .bind(actor.id, actor.spaceId).first<SpaceRow>(),
    env.DB.prepare(`SELECT type,mode,data_state,coverage_start,coverage_end,last_success_at FROM schedule_sources WHERE space_id=? LIMIT 1`)
      .bind(actor.spaceId).first<SpaceScheduleSource>(),
    env.DB.prepare(`
      SELECT ce.id,ce.space_id,ce.type,ce.title,ce.starts_at,ce.ends_at,ce.status,ce.blocks_booking,e.visibility,e.organizer_user_id
      FROM calendar_entries ce LEFT JOIN events e ON e.calendar_entry_id=ce.id
      WHERE ce.space_id=? AND ce.starts_at < ? AND ce.ends_at > ? AND ce.status <> 'superseded'
      ORDER BY ce.starts_at,ce.id LIMIT 500
    `).bind(actor.spaceId, until, from).all<SpaceCalendarEntry>(),
  ]);
  if (!space || !source) return jsonResponse({ error: 'FRAME_TIMELINE_UNAVAILABLE', room_id: actor.spaceId, date }, 503);
  let frames;
  try {
    const bookingUrl = new URL('/booking', request.url);
    bookingUrl.searchParams.set('space', actor.spaceId);
    frames = await ensureDeviceFrameTimeline({
      db: env.DB as unknown as Parameters<typeof ensureDeviceFrameTimeline>[0]['db'],
      store: env.FRAMES as Parameters<typeof ensureDeviceFrameTimeline>[0]['store'],
      loadFont: async () => {
        const font = await env.FRAMES!.get(env.DISPLAY_FONT_OBJECT_KEY!);
        if (!font) throw new Error('FRAME_FONT_UNAVAILABLE');
        return { buffers: [new Uint8Array(await font.arrayBuffer())], family: env.DISPLAY_FONT_FAMILY! };
      },
      spaceId: actor.spaceId,
      spaceName: space.name,
      bookingUrl: bookingUrl.toString(),
      date,
      source,
      entries: entries.results,
    });
  } catch {
    return jsonResponse({ error: 'FRAME_TIMELINE_GENERATION_FAILED', room_id: actor.spaceId, date }, 503);
  }
  if (!frames.length || frames[0].effective_from !== `${date}T00:00:00+08:00` || frames.at(-1)?.effective_until !== `${nextDate(date)}T00:00:00+08:00` || frames.some((frame, index) => index > 0 && frames[index - 1].effective_until !== frame.effective_from)) return jsonResponse({ error: 'FRAME_TIMELINE_INVALID' }, 503);
  const firstFrame = await env.DB.prepare(`SELECT schedule_revision,source_type,source_mode,data_state,profile_json FROM device_frames WHERE space_id=? AND local_date=? AND frame_revision=? LIMIT 1`)
    .bind(actor.spaceId, date, frames[0].frame_revision).first<{ schedule_revision: string; source_type: 'fixed' | 'seiue'; source_mode: 'demo' | 'production'; data_state: 'valid' | 'stale' | 'unavailable'; profile_json: string }>();
  if (!firstFrame) return jsonResponse({ error: 'FRAME_TIMELINE_UNAVAILABLE' }, 503);
  let renderProfile: DisplayProfile;
  try { renderProfile = JSON.parse(firstFrame.profile_json) as DisplayProfile; }
  catch { return jsonResponse({ error: 'FRAME_PROFILE_INVALID' }, 503); }
  const profile: DeviceManifest['display_profile'] = {
    id: renderProfile.id,
    width: renderProfile.width,
    height: renderProfile.height,
    format: renderProfile.format,
    bit_order: renderProfile.bitOrder,
    stride_bytes: renderProfile.strideBytes,
    one_bit: renderProfile.oneBit,
    orientation: renderProfile.orientation,
  };
  const manifest: DeviceManifest = {
    schema_version: 1,
    room_id: actor.spaceId,
    binding_revision: actor.bindingRevision ?? 0,
    date,
    timezone: 'Asia/Shanghai',
    source: { type: firstFrame.source_type, mode: firstFrame.source_mode },
    data_state: firstFrame.data_state,
    last_sync_at: source.last_success_at,
    schedule_revision: firstFrame.schedule_revision,
    display_profile: profile,
    frames,
    next_sync_after_seconds: 3,
  };
  try { validateDeviceManifest(manifest); } catch { return jsonResponse({ error: 'FRAME_TIMELINE_INVALID' }, 503); }
  return jsonResponse(manifest);
}
