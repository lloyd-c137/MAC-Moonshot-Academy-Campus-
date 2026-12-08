import { validateDeviceManifest, type DeviceManifest } from '../../../../src/features/tab/device/manifest';
import { boundDevice, jsonResponse, nextDate, shanghaiDate, toEffectiveTime, type DeviceApiEnvironment } from '../../../_shared/deviceApi';

interface Context { request: Request; env: DeviceApiEnvironment }
interface FrameRow {
  local_date: string; effective_from: string; effective_until: string; frame_revision: string; schedule_revision: string;
  source_type: 'fixed' | 'seiue'; source_mode: 'demo' | 'production'; data_state: 'valid' | 'stale' | 'unavailable';
  profile_json: string; byte_length: number; sha256: string; last_sync_at: string | null;
}

export async function onRequestGet({ request, env }: Context): Promise<Response> {
  if (!env.DB) return jsonResponse({ error: 'DEVICE_SERVICE_UNAVAILABLE' }, 503);
  const actor = await boundDevice(request, env);
  if (!actor) return jsonResponse({ error: 'DEVICE_AUTH_OR_BINDING_REQUIRED' }, 401);
  const date = shanghaiDate();
  const results = await env.DB.prepare(`
    SELECT f.local_date, f.effective_from, f.effective_until, f.frame_revision, f.schedule_revision,
      f.source_type, f.source_mode, f.data_state, f.profile_json, f.byte_length, f.sha256, s.last_success_at AS last_sync_at
    FROM device_frames f
    JOIN device_bindings b ON b.space_id=f.space_id AND b.device_id=? AND b.revoked_at IS NULL
    JOIN devices d ON d.id=b.device_id AND d.state='active'
    LEFT JOIN schedule_sources s ON s.space_id=f.space_id
    WHERE f.space_id=? AND f.local_date=?
    ORDER BY f.effective_from, f.frame_revision
  `).bind(actor.id, actor.spaceId, date).all<FrameRow>();
  if (!results.results.length) return jsonResponse({ error: 'FRAME_TIMELINE_UNAVAILABLE', room_id: actor.spaceId, date }, 503);
  const source = results.results[0];
  if (results.results.some((frame) => frame.schedule_revision !== source.schedule_revision || frame.source_type !== source.source_type || frame.source_mode !== source.source_mode || frame.data_state !== source.data_state || frame.profile_json !== source.profile_json)) return jsonResponse({ error: 'FRAME_TIMELINE_INCONSISTENT' }, 503);
  let profile: DeviceManifest['display_profile'];
  try { profile = JSON.parse(source.profile_json) as DeviceManifest['display_profile']; }
  catch { return jsonResponse({ error: 'FRAME_PROFILE_INVALID' }, 503); }
  const frames = results.results.map((frame, index) => ({
    effective_from: toEffectiveTime(date, frame.effective_from),
    effective_until: toEffectiveTime(date, frame.effective_until),
    frame_revision: frame.frame_revision,
    path: `/api/devices/me/frames/${encodeURIComponent(frame.frame_revision)}`,
    byte_length: frame.byte_length,
    sha256: frame.sha256,
  }));
  // A malformed or incomplete timeline is never sent as a valid device contract.
  if (frames[0].effective_from !== `${date}T00:00:00+08:00` || frames.at(-1)?.effective_until !== `${nextDate(date)}T00:00:00+08:00` || frames.some((frame, index) => index > 0 && frames[index - 1].effective_until !== frame.effective_from)) return jsonResponse({ error: 'FRAME_TIMELINE_INVALID' }, 503);
  const manifest: DeviceManifest = {
    schema_version: 1,
    room_id: actor.spaceId,
    binding_revision: actor.bindingRevision ?? 0,
    date,
    timezone: 'Asia/Shanghai',
    source: { type: source.source_type, mode: source.source_mode },
    data_state: source.data_state,
    last_sync_at: source.last_sync_at,
    schedule_revision: source.schedule_revision,
    display_profile: profile,
    frames,
    next_sync_after_seconds: 3,
  };
  try { validateDeviceManifest(manifest); } catch { return jsonResponse({ error: 'FRAME_TIMELINE_INVALID' }, 503); }
  return jsonResponse(manifest);
}
