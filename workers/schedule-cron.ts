import { refreshDueFixedSchedules } from '../functions/_shared/scheduledFixedScheduleRefresh';
import type { AuthDatabase } from '../functions/_shared/auth';

interface Env {
  DB: AuthDatabase & {
    batch(statements: Array<ReturnType<AuthDatabase['prepare']>>): Promise<Array<{ success: boolean; meta?: { changes?: number } }>>;
  };
}
interface ScheduledEvent { cron: string; scheduledTime: number }
interface ExecutionContext { waitUntil(promise: Promise<unknown>): void }

const worker = {
  scheduled(_event: ScheduledEvent, env: Env, context: ExecutionContext) {
    context.waitUntil(refreshDueFixedSchedules(env.DB).then((report) => {
      console.info(JSON.stringify({ job: 'fixed-schedule-coverage', ...report }));
    }).catch((error: unknown) => {
      console.error(JSON.stringify({ job: 'fixed-schedule-coverage', error: error instanceof Error ? error.message : 'SCHEDULE_CRON_FAILED' }));
    }));
  },
};

export default worker;
