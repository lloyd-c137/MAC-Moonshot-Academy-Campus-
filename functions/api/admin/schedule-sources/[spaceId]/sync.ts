import { authenticateRequest, canManage, isSameOriginMutation, type AuthEnvironment } from '../../../../_shared/auth';
import { SeiueClient } from '../../../../_shared/seiueClient';
import { seiueConfigFromEnvironment } from '../../../../_shared/seiueConfig';
import { syncSeiueSource } from '../../../../_shared/seiueScheduleSync';
import { jsonResponse } from '../../../../_shared/deviceApi';

interface Env extends AuthEnvironment {
  SEIUE_CLIENT_ID?: string; SEIUE_CLIENT_SECRET?: string; SEIUE_SCHOOL_ID?: string;
  SEIUE_PERMISSION_SCOPE?: string; SEIUE_TYPE_MAP_JSON?: string;
}
interface Context { request: Request; env: Env; params: { spaceId: string } }

export async function onRequestPost({ request, env, params }: Context): Promise<Response> {
  if (!env.DB?.batch) return jsonResponse({ error: 'SCHEDULE_SERVICE_UNAVAILABLE' }, 503);
  const actor = await authenticateRequest(request, env);
  if (!canManage(actor)) return jsonResponse({ error: 'ADMIN_AUTH_REQUIRED' }, 401);
  if (!isSameOriginMutation(request)) return jsonResponse({ error: 'SAME_ORIGIN_REQUIRED' }, 403);
  const source = await env.DB.prepare(`SELECT id,space_id,type,mode,external_place_id,data_state,last_success_at,sync_lock_token
    FROM schedule_sources WHERE space_id=? LIMIT 1`).bind(params.spaceId).first<{
      id: string; space_id: string; type: string; mode: 'demo' | 'production'; external_place_id: string | null;
      data_state: 'valid' | 'stale' | 'unavailable'; last_success_at: string | null; sync_lock_token: string | null;
    }>();
  if (!source || source.type !== 'seiue') return jsonResponse({ error: 'SEIUE_SOURCE_NOT_CONFIGURED' }, 404);
  if (source.mode !== 'production') return jsonResponse({ error: 'SEIUE_DEMO_SOURCE_CANNOT_SYNC' }, 409);
  const result = await syncSeiueSource({ db: env.DB as never, source, client: new SeiueClient(), config: seiueConfigFromEnvironment(env) });
  if (result.state === 'synced') {
    await env.DB.prepare(`INSERT INTO audit_logs (id,actor_type,actor_id,action,resource_type,resource_id,metadata_json)
      VALUES (?,'user',?,'schedule.seiue_manual_sync','schedule_source',?,?)`)
      .bind(`audit_${crypto.randomUUID()}`, actor.id, source.id, JSON.stringify({ spaceId: source.space_id, count: result.entryCount, revision: result.revision })).run();
  }
  return jsonResponse(result, result.state === 'synced' ? 200 : result.state === 'skipped' ? 409 : 502);
}
