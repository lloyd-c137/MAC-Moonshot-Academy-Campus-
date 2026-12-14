import { refreshDueFixedSchedules } from '../functions/_shared/scheduledFixedScheduleRefresh';
import { seiueConfigFromEnvironment } from '../functions/_shared/seiueConfig';
import { syncDueSeiueSources } from '../functions/_shared/seiueScheduleSync';
import type { AuthDatabase } from '../functions/_shared/auth';

interface Env {
  DB: AuthDatabase & {
    batch(statements: Array<ReturnType<AuthDatabase['prepare']>>): Promise<Array<{ success: boolean; meta?: { changes?: number } }>>;
  };
  SEIUE_CLIENT_ID?: string; SEIUE_CLIENT_SECRET?: string; SEIUE_SCHOOL_ID?: string;
  SEIUE_PERMISSION_SCOPE?: string; SEIUE_TYPE_MAP_JSON?: string;
}
interface ScheduledEvent { cron: string; scheduledTime: number }
interface ExecutionContext { waitUntil(promise: Promise<unknown>): void }

const worker = {
  scheduled(_event: ScheduledEvent, env: Env, context: ExecutionContext) {
    context.waitUntil(Promise.allSettled([
      refreshDueFixedSchedules(env.DB).then((report) => console.info(JSON.stringify({ job: 'fixed-schedule-coverage', ...report }))),
      syncDueSeiueSources({ db: env.DB, config: seiueConfigFromEnvironment(env) }).then((results) => {
        const summary = results.reduce<Record<string, number>>((value, result) => { value[result.state] = (value[result.state] ?? 0) + 1; return value; }, {});
        console.info(JSON.stringify({ job: 'seiue-schedule-sync', ...summary }));
      }),
    ]).then((results) => {
      results.forEach((result, index) => { if (result.status === 'rejected') console.error(JSON.stringify({ job: index === 0 ? 'fixed-schedule-coverage' : 'seiue-schedule-sync', error: 'SCHEDULE_CRON_FAILED' })); });
    }));
  },
};

export default worker;
