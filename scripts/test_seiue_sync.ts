import assert from 'node:assert/strict';
import { SeiueClientError, type SeiueConfig, type SeiuePlaceEvent } from '../functions/_shared/seiueClient';
import { syncSeiueSource } from '../functions/_shared/seiueScheduleSync';

class Statement {
  values: unknown[] = [];
  constructor(readonly sql: string) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  async first<T>() { return null as T | null; }
  async all<T>() { return { results: [] as T[] }; }
  async run() { return { success: true }; }
}
class Db {
  availableLock = true;
  batches: Statement[][] = [];
  prepare(sql: string) { return new Statement(sql); }
  async firstStatement<T>(statement: Statement): Promise<T | null> {
    if (statement.sql.includes('UPDATE schedule_sources SET sync_lock_token')) {
      if (!this.availableLock) return null;
      return { id: 'source-M123', space_id: 'M123', type: 'seiue', mode: 'production', external_place_id: '2401', data_state: 'valid', last_success_at: null, sync_lock_token: statement.values[0] } as T;
    }
    return null;
  }
  async batch(statements: Statement[]) { this.batches.push(statements); return statements.map(() => ({ success: true })); }
}

// Override first() per statement to model the atomic D1 lease claim.
const db = new Db();
const originalPrepare = db.prepare.bind(db);
db.prepare = (sql: string) => {
  const statement = originalPrepare(sql);
  statement.first = async <T>() => db.firstStatement<T>(statement);
  return statement;
};
const source = { id: 'source-M123', space_id: 'M123', type: 'seiue', mode: 'production' as const, external_place_id: '2401', data_state: 'valid' as const, last_success_at: null, sync_lock_token: null };
const config: SeiueConfig = { clientId: 'fixture-client', clientSecret: 'fixture-secret', schoolId: '42', permissionScope: 'calendar:read', typeMap: { lesson: 'course' } };
const fixture: SeiuePlaceEvent[] = [{ type: 'lesson', title: 'Studio', start_time: '2026-12-08 09:00:00', end_time: '2026-12-08 09:45:00', place_id: 2401 }];
let calls = 0;
const client = { async getPlaceEvents(_config: SeiueConfig, place: number, start: string, end: string) { calls += 1; assert.equal(place, 2401); assert.match(start, /^\d{4}-\d{2}-\d{2} 00:00:00$/); assert.match(end, /^\d{4}-\d{2}-\d{2} 00:00:00$/); return Promise.resolve(fixture); } };
const now = new Date('2026-12-08T02:00:00.000Z');
const first = await syncSeiueSource({ db: db as never, source, client, config, now });
assert.equal(first.state, 'synced');
assert.equal(first.entryCount, 1);
assert.equal(db.batches.length, 1, 'replacement, upsert, freshness and audit are one D1 batch');
assert.equal(db.batches[0].length, 4);
assert.match(db.batches[0][0].sql, /status='superseded'/);
assert.match(db.batches[0][0].sql, /sync_lock_token=\?/);
assert.match(db.batches[0][1].sql, /ON CONFLICT\(space_id,source,source_id\) DO UPDATE/);
assert.match(db.batches[0][2].sql, /last_error_code=NULL/);
const encoded = String(db.batches[0][1].values[1]);
const record = JSON.parse(encoded)[0] as { source_id: string; starts_at: string; title: string };
assert.equal(record.starts_at, '2026-12-08T01:00:00.000Z');
assert.equal(record.title, 'Studio');
const again = await syncSeiueSource({ db: db as never, source, client, config, now });
const againRecord = JSON.parse(String(db.batches[1][1].values[1]))[0] as { source_id: string };
assert.equal(again.state, 'synced');
assert.equal(againRecord.source_id, record.source_id, 'repeated complete snapshot produces idempotent calendar key');

db.batches = [];
const failedClient = { async getPlaceEvents() { throw new SeiueClientError('SEIUE_UPSTREAM_UNAVAILABLE'); } };
const failure = await syncSeiueSource({ db: db as never, source, client: failedClient, config, now });
assert.equal(failure.state, 'stale');
assert.equal(db.batches.length, 1);
assert.match(db.batches[0][0].sql, /last_success_at IS NULL THEN 'unavailable' ELSE 'stale'/);
assert.equal(db.batches[0].some((item) => item.sql.includes('calendar_entries')), false, 'failure retains prior calendar rows');

db.availableLock = false;
const before = calls;
const locked = await syncSeiueSource({ db: db as never, source, client, config, now });
assert.equal(locked.state, 'skipped');
assert.equal(calls, before, 'busy source lock prevents a competing upstream request');
console.log('SEIUE sync local service tests PASS: D1 lease, atomic fenced snapshot, idempotent keys, stale-cache retention and contention handling.');
