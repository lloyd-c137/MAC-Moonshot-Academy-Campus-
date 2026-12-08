import assert from 'node:assert/strict';
import { refreshDueFixedSchedules } from '../functions/_shared/scheduledFixedScheduleRefresh';

const source = {
  id: 'fixed:M104', space_id: 'M104', mode: 'demo' as const, data_state: 'valid' as const,
  valid_from: '2026-12-01', valid_through: '2027-01-31', week_anchor: '2026-12-07', anchor_week_pattern: 'odd' as const,
  coverage_start: null as string | null, coverage_end: null as string | null, updated_at: '2026-12-08T00:00:00.000Z',
};
const rule = {
  id: 'fixed:M104:math', source_record_id: 'math', weekday: 1, week_pattern: 'every' as const,
  starts_on: '2026-12-01', ends_on: '2027-01-31', starts_at: '09:00', ends_at: '10:00', title: 'Mathematics',
};

class Statement {
  values: unknown[] = [];
  constructor(readonly sql: string) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  async first<T>() { return null as T | null; }
  async all<T>() {
    if (this.sql.includes('FROM schedule_sources')) {
      const target = String(this.values[0]);
      const due = !source.coverage_end || source.coverage_end < target || !source.coverage_start || source.coverage_start > String(this.values[1]);
      return { results: (due ? [{ ...source }] : []) as T[] };
    }
    if (this.sql.includes('FROM schedule_rules')) return { results: [rule as T] };
    if (this.sql.includes('FROM schedule_exceptions')) return { results: [] as T[] };
    throw new Error(`Unexpected query: ${this.sql}`);
  }
  async run() { return { success: true }; }
}

class MemoryDb {
  batches: Statement[][] = [];
  prepare(sql: string) { return new Statement(sql); }
  async batch(statements: Statement[]) {
    this.batches.push(statements);
    const sourceWrite = statements[0];
    if (sourceWrite.sql.includes('INSERT INTO schedule_sources')) {
      source.coverage_start = String(sourceWrite.values[3]);
      source.coverage_end = String(sourceWrite.values[4]);
      source.updated_at = String(sourceWrite.values[7]);
    }
    return statements.map(() => ({ success: true }));
  }
}

const db = new MemoryDb();
const typedDb = db as unknown as Parameters<typeof refreshDueFixedSchedules>[0];
const now = new Date('2026-12-08T02:00:00.000Z'); // 10:00 in the campus timezone.
const first = await refreshDueFixedSchedules(typedDb, now);
assert.equal(first.checked, 1);
assert.deepEqual(first.failed, []);
assert.equal(first.refreshed.length, 1);
assert.equal(first.refreshed[0].from, '2026-12-08');
assert.equal(first.refreshed[0].through, '2027-01-07');
assert.equal(first.refreshed[0].entryCount, 5);
assert.equal(db.batches.length, 1);
assert.equal(db.batches[0].length, 4, 'Scheduled refresh reuses the atomic shared-calendar write batch without replacing definitions.');
assert.match(db.batches[0].at(-1)?.sql ?? '', /INSERT INTO audit_logs/);
assert.equal(db.batches[0].at(-1)?.values[1], 'system', 'Scheduled refresh must audit as a system actor.');

const second = await refreshDueFixedSchedules(typedDb, now);
assert.equal(second.checked, 0, 'A repeated cron tick must not rewrite already covered days.');
assert.equal(db.batches.length, 1);
console.log('Fixed schedule Cron refresh tests passed.');
