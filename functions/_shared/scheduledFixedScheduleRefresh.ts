import { fixedScheduleDocumentFromDatabase, buildFixedScheduleImportPlan, fixedScheduleWriteStatements, type StoredFixedScheduleSource } from './fixedScheduleImport';
import type { AuthDatabase } from './auth';
import { shanghaiDate } from './deviceApi';

type ScheduleDatabase = AuthDatabase & {
  batch(statements: Array<ReturnType<AuthDatabase['prepare']>>): Promise<Array<{ success: boolean; meta?: { changes?: number } }>>;
};

interface SourceRow extends StoredFixedScheduleSource {
  space_id: string;
  coverage_start: string | null;
  coverage_end: string | null;
  updated_at: string;
}
interface RuleRow { id: string; source_record_id: string | null; weekday: number; week_pattern: 'every' | 'odd' | 'even'; starts_on: string; ends_on: string; starts_at: string; ends_at: string; title: string }
interface ExceptionRow { id: string; source_record_id: string | null; rule_source_record_id: string | null; original_date: string; exception_type: 'cancel' | 'move' | 'replace' | 'add'; starts_at: string | null; ends_at: string | null; title: string | null; destination_space_id: string | null }

const DAY_MS = 86_400_000;
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const later = (a: string, b: string) => a > b ? a : b;
const earlier = (a: string, b: string) => a < b ? a : b;

export interface FixedRefreshReport {
  checked: number;
  refreshed: Array<{ roomId: string; from: string; through: string; entryCount: number }>;
  skipped: string[];
  failed: Array<{ roomId: string; reason: string }>;
}

/** Rolling fixed-schedule materialization for the MAC Worker Cron. Uses the same normalized rules and D1 batch as Admin refresh. */
export async function refreshDueFixedSchedules(db: ScheduleDatabase, now = new Date()): Promise<FixedRefreshReport> {
  const today = shanghaiDate(now);
  const target = addDays(today, 30);
  const sources = await db.prepare(`SELECT id,space_id,mode,data_state,valid_from,valid_through,week_anchor,anchor_week_pattern,
      coverage_start,coverage_end,updated_at
    FROM schedule_sources WHERE type='fixed' AND valid_through IS NOT NULL AND data_state='valid'
      AND (coverage_end IS NULL OR coverage_end<? OR coverage_start IS NULL OR coverage_start>?)
    ORDER BY updated_at,id LIMIT 25`).bind(target, today).all<SourceRow>();
  const report: FixedRefreshReport = { checked: sources.results.length, refreshed: [], skipped: [], failed: [] };

  for (const source of sources.results) {
    const from = later(today, source.valid_from ?? today);
    const through = earlier(addDays(from, 30), source.valid_through ?? from);
    if (through < from) {
      report.skipped.push(source.space_id);
      continue;
    }
    const days = Math.floor((Date.parse(`${through}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
    try {
      const [rules, exceptions] = await Promise.all([
        db.prepare(`SELECT id,source_record_id,weekday,week_pattern,starts_on,ends_on,starts_at,ends_at,title
          FROM schedule_rules WHERE source_id=? AND space_id=? ORDER BY id`).bind(source.id, source.space_id).all<RuleRow>(),
        db.prepare(`SELECT id,source_record_id,rule_source_record_id,original_date,exception_type,starts_at,ends_at,title,destination_space_id
          FROM schedule_exceptions WHERE source_id=? AND space_id=? ORDER BY id`).bind(source.id, source.space_id).all<ExceptionRow>(),
      ]);
      const document = fixedScheduleDocumentFromDatabase({ source, rules: rules.results, exceptions: exceptions.results });
      const plan = await buildFixedScheduleImportPlan({ document, roomId: source.space_id, from, days, sourceId: source.id });
      await db.batch(fixedScheduleWriteStatements(db, plan, 'mac-schedule-cron', now.toISOString(), {
        replaceDefinitions: false,
        action: 'schedule.fixed_refresh',
        actorType: 'system',
      }));
      report.refreshed.push({ roomId: source.space_id, from: plan.from, through: plan.through, entryCount: plan.entries.length });
    } catch (error) {
      const reason = error instanceof Error ? error.message.slice(0, 160) : 'SCHEDULE_REFRESH_FAILED';
      // Preserve the last materialized calendar but fail closed for new bookings until an admin resolves the source.
      try {
        await db.batch([
          db.prepare(`UPDATE schedule_sources SET data_state='stale',updated_at=? WHERE id=? AND data_state='valid'`).bind(now.toISOString(), source.id),
          db.prepare(`INSERT INTO audit_logs (id,actor_type,actor_id,action,resource_type,resource_id,metadata_json)
            VALUES (?,'system','mac-schedule-cron','schedule.fixed_refresh_failed','schedule_source',?,?)`)
            .bind(`audit_${crypto.randomUUID()}`, source.id, JSON.stringify({ roomId: source.space_id, reason })),
        ]);
      } catch { /* The cron logs the failure; a failed audit batch must not erase the materialized calendar. */ }
      report.failed.push({ roomId: source.space_id, reason });
    }
  }
  return report;
}
