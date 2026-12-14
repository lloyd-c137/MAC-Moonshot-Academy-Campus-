import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { spawnSync } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { hashCredentialForStorage } from '../functions/_shared/auth';
import { buildFixedScheduleImportPlan, fixedScheduleDocumentFromDatabase, fixedScheduleWriteStatements } from '../functions/_shared/fixedScheduleImport';
import { onRequestGet as loadFixedSchedule, onRequestPost } from '../functions/api/admin/schedules/fixed';
import { onRequestPost as refreshSchedule } from '../functions/api/admin/schedules/refresh';
import { fixedScheduleForDay } from '../src/features/tab/calendar';
import { FIXED_SCHEDULE_CSV_COLUMNS, parseFixedScheduleCsv, parseFixedScheduleXlsx } from '../src/features/tab/fixedScheduleCsv';
import type { FixedScheduleDocument } from '../src/features/tab/calendar';

const document: FixedScheduleDocument = {
  schemaVersion: 1,
  source: { type: 'fixed', mode: 'demo' },
  timezone: 'Asia/Shanghai',
  validFrom: '2026-12-07',
  validThrough: '2026-12-14',
  weekAnchor: '2026-12-07',
  anchorWeekPattern: 'odd',
  dataState: 'valid',
  rules: [
    { id: 'math', roomId: 'M104', title: '数学,工作室', weekday: 2, startsOn: '2026-12-07', endsOn: '2026-12-14', start: '08:30', end: '09:20', weekPattern: 'every' },
    { id: 'science', roomId: 'M104', title: '科学', weekday: 2, startsOn: '2026-12-07', endsOn: '2026-12-14', start: '10:00', end: '10:50', weekPattern: 'odd' },
  ],
  exceptions: [
    { id: 'math-move', roomId: 'M104', date: '2026-12-08', type: 'move', ruleId: 'math', destinationRoomId: 'M105' },
    { id: 'club-add', roomId: 'M104', date: '2026-12-09', type: 'add', title: '社团活动', start: '15:00', end: '16:00' },
  ],
};

const csvDocument = parseFixedScheduleCsv(`# MAC Fixed Schedule CSV v1
# room_id=M104
# mode=demo
# data_state=valid
# valid_from=2026-12-07
# valid_through=2026-12-14
# week_anchor=2026-12-07
# anchor_week_pattern=odd
record_type,id,room_id,title,weekday,week_pattern,starts_on,ends_on,start,end,date,exception_type,rule_id,destination_room_id
rule,math,M104,"数学,工作室",2,every,2026-12-07,2026-12-14,08:30,09:20,,,,
rule,science,M104,科学,2,odd,2026-12-07,2026-12-14,10:00,10:50,,,,
exception,math-move,M104,,,,,,,,2026-12-08,move,math,M105
exception,club-add,M104,社团活动,,,,,15:00,16:00,2026-12-09,add,,
`);
assert.equal((await buildFixedScheduleImportPlan({ document: csvDocument, roomId: 'M104', from: '2026-12-08', days: 7 })).sourceRevision,
  (await buildFixedScheduleImportPlan({ document, roomId: 'M104', from: '2026-12-08', days: 7 })).sourceRevision,
  'MAC CSV and equivalent normalized JSON must produce the same schedule revision.');
const cell = (ref: string, value: string | number) => `<c r="${ref}"${typeof value === 'number' ? '' : ' t="inlineStr"'}>${typeof value === 'number' ? `<v>${value}</v>` : `<is><t>${value}</t></is>`}</c>`;
const row = (index: number, values: (string | number)[]) => `<row r="${index}">${values.map((value, column) => cell(`${String.fromCharCode(65 + column)}${index}`, value)).join('')}</row>`;
const metadataRows = [row(1, ['MAC Fixed Schedule XLSX v1']), row(2, ['key', 'value']), ...Object.entries({ room_id: 'M104', mode: 'demo', data_state: 'valid', valid_from: '2026-12-07', valid_through: '2026-12-14', week_anchor: '2026-12-07', anchor_week_pattern: 'odd' }).map(([key, value], index) => row(index + 3, [key, value]))];
const scheduleRows = [row(1, [...FIXED_SCHEDULE_CSV_COLUMNS]),
  row(2, ['rule', 'math', 'M104', '数学,工作室', 2, 'every', '2026-12-07', '2026-12-14', 510 / 1440, 560 / 1440, '', '', '', '']),
  row(3, ['rule', 'science', 'M104', '科学', 2, 'odd', '2026-12-07', '2026-12-14', '10:00', '10:50', '', '', '', '']),
  row(4, ['exception', 'math-move', 'M104', '', '', '', '', '', '', '', '2026-12-08', 'move', 'math', 'M105']),
  row(5, ['exception', 'club-add', 'M104', '社团活动', '', '', '', '', '15:00', '16:00', '2026-12-09', 'add', '', ''])];
const workbookFiles = {
  'xl/workbook.xml': strToU8('<workbook xmlns:r="urn:test"><sheets><sheet name="Metadata" sheetId="1" r:id="rId1"/><sheet name="Schedule" sheetId="2" r:id="rId2"/></sheets></workbook>'),
  'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>'),
  'xl/worksheets/sheet1.xml': strToU8(`<worksheet><sheetData>${metadataRows.join('')}</sheetData></worksheet>`),
  'xl/worksheets/sheet2.xml': strToU8(`<worksheet><sheetData>${scheduleRows.join('')}</sheetData></worksheet>`),
};
const workbookBytes = zipSync(workbookFiles);
const xlsxDocument = await parseFixedScheduleXlsx(workbookBytes.buffer.slice(workbookBytes.byteOffset, workbookBytes.byteOffset + workbookBytes.byteLength) as ArrayBuffer);
assert.equal((await buildFixedScheduleImportPlan({ document: xlsxDocument, roomId: 'M104', from: '2026-12-08', days: 7 })).sourceRevision,
  (await buildFixedScheduleImportPlan({ document, roomId: 'M104', from: '2026-12-08', days: 7 })).sourceRevision,
  'MAC XLSX and equivalent normalized JSON must produce the same semantic revision.');
const asArrayBuffer = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
await assert.rejects(() => parseFixedScheduleXlsx(asArrayBuffer(zipSync({ ...workbookFiles, 'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Target="../worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>') }))), /XLSX_SHEET_PATH_INVALID/);
await assert.rejects(() => parseFixedScheduleXlsx(asArrayBuffer(zipSync({ ...workbookFiles, 'xl/worksheets/sheet2.xml': strToU8(`<worksheet><sheetData><row r="2"><c r="A2"><f>1+1</f><v>2</v></c></row></sheetData></worksheet>`) }))), /XLSX_FORMULA_OR_ERROR_CELL/);
await assert.rejects(() => parseFixedScheduleXlsx(new ArrayBuffer(262_145)), /XLSX_FILE_SIZE_LIMIT/);
assert.equal((await buildFixedScheduleImportPlan({ document: { ...csvDocument, rules: [], exceptions: [csvDocument.exceptions[1]] }, roomId: 'M104', from: '2026-12-09', days: 1 })).entries.length, 1, 'A date-only fixed schedule may be represented by add exceptions without invented recurrence rules.');
assert.throws(() => parseFixedScheduleCsv('# room_id=M104\nnot,a,valid,header'), /CSV_METADATA_MISSING/);

const plan = await buildFixedScheduleImportPlan({ document, roomId: 'M104', from: '2026-12-08', days: 7 });
assert.equal(plan.affectedRooms.join(','), 'M104,M105');
assert.equal(plan.entries.length, 4); // Tue source moved-out + destination moved-in; Wed ad-hoc + no parity course.
const movedOut = plan.entries.find((entry) => entry.space_id === 'M104' && entry.title.includes('调至'))!;
const movedIn = plan.entries.find((entry) => entry.space_id === 'M105')!;
assert.equal(movedOut.status, 'cancelled');
assert.equal(movedOut.blocks_booking, 0);
assert.equal(movedOut.starts_at, '2026-12-08T00:30:00.000Z');
assert.equal(movedIn.status, 'active');
assert.equal(movedIn.starts_at, movedOut.starts_at);
assert.equal(plan.rules[0].weekday, 1); // DB schema uses Monday=0.
assert.equal(plan.entries.filter((entry) => entry.source_revision === plan.sourceRevision).length, plan.entries.length);
const restoredDocument = fixedScheduleDocumentFromDatabase({
  source: { id: plan.sourceId, space_id: plan.roomId, mode: plan.mode, data_state: plan.dataState, valid_from: plan.validFrom, valid_through: plan.validThrough, week_anchor: plan.weekAnchor, anchor_week_pattern: plan.anchorWeekPattern },
  rules: plan.rules.map((rule) => ({ id: String(rule.id), source_record_id: String(rule.source_record_id), weekday: Number(rule.weekday), week_pattern: rule.week_pattern as 'every' | 'odd' | 'even', starts_on: String(rule.starts_on), ends_on: String(rule.ends_on), starts_at: String(rule.starts_at), ends_at: String(rule.ends_at), title: String(rule.title) })),
  exceptions: plan.exceptions.map((item) => ({ id: String(item.id), source_record_id: String(item.source_record_id), rule_source_record_id: item.rule_source_record_id ? String(item.rule_source_record_id) : null, original_date: String(item.original_date), exception_type: item.exception_type as 'cancel' | 'move' | 'replace' | 'add', starts_at: item.starts_at ? String(item.starts_at) : null, ends_at: item.ends_at ? String(item.ends_at) : null, title: item.title ? String(item.title) : null, destination_space_id: item.destination_space_id ? String(item.destination_space_id) : null })),
});
assert.equal((await buildFixedScheduleImportPlan({ document: restoredDocument, roomId: 'M104', from: '2026-12-08', days: 7 })).sourceRevision, plan.sourceRevision, 'Stored rules, exceptions, and parity anchor must round-trip to the same revision.');
assert.deepEqual(fixedScheduleForDay(restoredDocument, 'M104', '2026-12-08').lessons.map((lesson) => lesson.status).sort(), ['moved_out', 'scheduled']);
assert.deepEqual(fixedScheduleForDay(restoredDocument, 'M105', '2026-12-08').lessons.map((lesson) => lesson.status), ['scheduled']);
assert.equal((await buildFixedScheduleImportPlan({ document, roomId: 'M104', from: '2026-12-08', days: 7 })).sourceRevision, plan.sourceRevision);
assert.equal((await buildFixedScheduleImportPlan({ document: { ...document, fetchedAt: '2026-12-08T00:00:00Z' }, roomId: 'M104', from: '2026-12-08', days: 7 })).sourceRevision, plan.sourceRevision);
await assert.rejects(() => buildFixedScheduleImportPlan({ document, roomId: 'M104', from: '2026-12-08', days: 8 }), /IMPORT_WINDOW_OUTSIDE_SOURCE_COVERAGE/);
await assert.rejects(() => buildFixedScheduleImportPlan({ document, roomId: 'M103', from: '2026-12-08', days: 1 }), /IMPORT_MUST_BE_SCOPED_TO_ONE_SOURCE_ROOM/);

const adminToken = 'fixed-import-admin-token-0123456789-very-long';
const adminHash = await hashCredentialForStorage(adminToken);
class Statement {
  values: unknown[] = [];
  constructor(readonly sql: string, private readonly db: MockDb) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  first<T>() { return this.db.first<T>(this.sql, this.values); }
  all<T>() { return this.db.all<T>(this.sql, this.values); }
  run() { return Promise.resolve({ success: true, meta: { changes: 1 } }); }
}
class MockDb {
  batches: Statement[][] = [];
  sqlError = '';
  prepare(sql: string) { return new Statement(sql, this); }
  async first<T>(sql: string, values: unknown[]): Promise<T | null> {
    if (sql.includes('FROM user_sessions')) return values[0] === adminHash ? ({ id: 'review-admin', role: 'admin' } as T) : null;
    if (sql.includes('FROM spaces')) return values[0] === 'M104' ? ({ id: 'M104' } as T) : null;
    if (sql.includes('FROM schedule_sources')) return null;
    return null;
  }
  async all<T>(sql: string, _values: unknown[]) { return sql.includes('calendar_entries ce') ? { results: [{ id: 'existing-booking', space_id: 'M104', type: 'booking', title: 'Existing booking', starts_at: '2026-12-08T02:10:00Z', ends_at: '2026-12-08T02:40:00Z' } as T] } : { results: [] as T[] }; }
  async batch(statements: Statement[]) {
    this.batches.push(statements);
    const migrationNames = (await readdir(resolve('migrations'))).filter((name) => name.endsWith('.sql')).sort();
    const migrations = await Promise.all(migrationNames.map(async (name) => ({ name, sql: await readFile(resolve('migrations', name), 'utf8') })));
    const payload = JSON.stringify({ migrations, statements: statements.map((statement) => ({ sql: statement.sql, values: statement.values })) });
    const python = String.raw`import json, sqlite3, sys
payload=json.load(sys.stdin)
db=sqlite3.connect(':memory:')
db.execute('PRAGMA foreign_keys=ON')
for migration in payload['migrations']:
    db.executescript(migration['sql'])
db.execute("INSERT INTO users (id,identity_provider,provider_subject,role,verified_at) VALUES ('u1','test','sub1','member','2026-01-01T00:00:00Z')")
db.execute("INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id) VALUES ('booking-entry','M104','booking','Existing booking','2026-12-08T02:10:00Z','2026-12-08T02:40:00Z','active','booking','booking-1')")
db.execute("INSERT INTO bookings (id,calendar_entry_id,user_id,idempotency_key) VALUES ('booking-1','booking-entry','u1','idempotency-1')")
try:
    with db:
        for item in payload['statements']:
            db.execute(item['sql'], item['values'])
    with db:
        for index,item in enumerate(payload['statements']):
            if index == 7: item['values'][0]='audit_second'
            db.execute(item['sql'], item['values'])
except Exception as exc:
    print(str(exc), file=sys.stderr)
    sys.exit(1)
counts={name:db.execute('SELECT COUNT(*) FROM '+name).fetchone()[0] for name in ('schedule_sources','schedule_rules','schedule_exceptions','calendar_entries','audit_logs')}
counts['source']=db.execute('SELECT type,mode,coverage_start,coverage_end,data_state,valid_from,valid_through,week_anchor,anchor_week_pattern FROM schedule_sources WHERE space_id=?',('M104',)).fetchone()
counts['booking_status']=db.execute("SELECT b.status,ce.status FROM bookings b JOIN calendar_entries ce ON ce.id=b.calendar_entry_id WHERE b.id='booking-1'").fetchone()
print(json.dumps(counts))`;
    const result = spawnSync('python3', ['-c', python], { input: payload, encoding: 'utf8' });
    this.sqlError = result.stderr;
    if (result.status !== 0) return [];
    const counts = JSON.parse(result.stdout) as { schedule_sources: number; schedule_rules: number; schedule_exceptions: number; calendar_entries: number; audit_logs: number; source: string[]; booking_status: string[] };
    this.sqlError = JSON.stringify(counts);
    assert.equal(counts.schedule_sources, 1);
    assert.equal(counts.schedule_rules, 2);
    assert.equal(counts.schedule_exceptions, 2);
    assert.equal(counts.calendar_entries, 5);
    assert.equal(counts.audit_logs, 3); // One source conflict audit, one explicit audit per import; replay adds no duplicate calendar conflict.
    assert.deepEqual(counts.source, ['fixed', 'demo', '2026-12-08', '2026-12-14', 'valid', '2026-12-07', '2026-12-14', '2026-12-07', 'odd']);
    assert.deepEqual(counts.booking_status, ['conflict', 'conflict']);
    this.sqlError = '';
    return statements.map(() => ({ success: true }));
  }
}
const db = new MockDb();
const env = { DB: db };
const request = (body: unknown, origin = true) => new Request('https://mac.test/api/admin/schedules/fixed', {
  method: 'POST',
  headers: { cookie: `mac_session=${adminToken}`, 'content-type': 'application/json', ...(origin ? { origin: 'https://mac.test' } : {}) },
  body: JSON.stringify(body),
});
const previewResponse = await onRequestPost({ request: request({ roomId: 'M104', from: '2026-12-08', days: 7, document, preview: true }), env });
assert.equal(previewResponse.status, 200);
const preview = await previewResponse.json() as { preview_only: boolean; import_revision: string; calendar_conflicts: unknown[] };
assert.equal(preview.preview_only, true);
assert.equal(preview.calendar_conflicts.length, 1);
assert.equal(db.batches.length, 0);
assert.equal((await onRequestPost({ request: request({ roomId: 'M104', from: '2026-12-08', days: 7, document }), env })).status, 428);
assert.equal((await onRequestPost({ request: request({ roomId: 'M104', from: '2026-12-08', days: 7, document, confirmRevision: 'stale' }), env })).status, 409);
const importResponse = await onRequestPost({ request: request({ roomId: 'M104', from: '2026-12-08', days: 7, document, confirmRevision: preview.import_revision }), env });
assert.equal(importResponse.status, 201, db.sqlError || await importResponse.text());
assert.equal(db.sqlError, '', `SQLite batch integration failed: ${db.sqlError}`);
assert.equal(db.batches.length, 1);
assert.equal(db.batches[0].length, 8); // One atomic source/rules/exceptions/projection/audit batch.
assert.match(db.batches[0][6].sql, /ON CONFLICT\(space_id,source,source_id\) DO UPDATE/);
assert.equal((await onRequestPost({ request: request({ roomId: 'M104', from: '2026-12-08', days: 7, document }, false), env })).status, 403);
assert.equal((await onRequestPost({ request: new Request('https://mac.test/api/admin/schedules/fixed', { method: 'POST', body: '{}' }), env })).status, 401);

class RefreshDb extends MockDb {
  override async first<T>(sql: string, values: unknown[]): Promise<T | null> {
    if (sql.includes('FROM user_sessions')) return values[0] === adminHash ? ({ id: 'review-admin', role: 'admin' } as T) : null;
    if (sql.includes('FROM schedule_sources')) return ({ id: plan.sourceId, space_id: plan.roomId, mode: plan.mode, data_state: plan.dataState, valid_from: plan.validFrom, valid_through: plan.validThrough, week_anchor: plan.weekAnchor, anchor_week_pattern: plan.anchorWeekPattern } as T);
    return null;
  }
  override async all<T>(sql: string, _values: unknown[]) {
    if (sql.includes('FROM schedule_rules')) return { results: plan.rules as unknown as T[] };
    if (sql.includes('FROM schedule_exceptions')) return { results: plan.exceptions as unknown as T[] };
    return { results: [] as T[] };
  }
  override async batch(statements: Statement[]) {
    this.batches.push(statements);
    return statements.map(() => ({ success: true }));
  }
}
const refreshDb = new RefreshDb();
const loadedResponse = await loadFixedSchedule({ request: new Request('https://mac.test/api/admin/schedules/fixed?roomId=M104', { headers: { cookie: `mac_session=${adminToken}` } }), env: { DB: refreshDb } });
assert.equal(loadedResponse.status, 200);
const loadedSchedule = await loadedResponse.json() as { document: FixedScheduleDocument; source_revision: string };
assert.equal(loadedSchedule.document.rules.length, 2);
assert.equal(loadedSchedule.document.exceptions.length, 2);
assert.equal(loadedSchedule.source_revision, plan.sourceRevision, 'Authenticated schedule loading rehydrates the same semantic revision for the editor.');
assert.equal((await loadFixedSchedule({ request: new Request('https://mac.test/api/admin/schedules/fixed?roomId=M104'), env: { DB: refreshDb } })).status, 401);
assert.equal((await loadFixedSchedule({ request: new Request('https://mac.test/api/admin/schedules/fixed?roomId=bad%20room', { headers: { cookie: `mac_session=${adminToken}` } }), env: { DB: refreshDb } })).status, 400);
const refreshResponse = await refreshSchedule({ request: new Request('https://mac.test/api/admin/schedules/refresh', {
  method: 'POST', headers: { cookie: `mac_session=${adminToken}`, origin: 'https://mac.test', 'content-type': 'application/json' },
  body: JSON.stringify({ roomId: 'M104', from: '2026-12-08', days: 7 }),
}), env: { DB: refreshDb } });
assert.equal(refreshResponse.status, 200, await refreshResponse.clone().text());
const refreshPayload = await refreshResponse.json() as { materialized_entry_count: number; source_revision: string };
assert.equal(refreshPayload.materialized_entry_count, plan.entries.length);
assert.equal(refreshPayload.source_revision, plan.sourceRevision);
assert.equal(refreshDb.batches.length, 1);
assert.equal(refreshDb.batches[0].length, 4, 'Refresh updates source coverage, supersedes stale rows, upserts entries, and audits atomically without replacing rules.');
assert.match(refreshDb.batches[0][0].sql, /valid_from/);
assert.equal((await refreshSchedule({ request: new Request('https://mac.test/api/admin/schedules/refresh', { method: 'POST', body: '{}' }), env: { DB: refreshDb } })).status, 401);
const cronBatch = fixedScheduleWriteStatements(refreshDb, plan, 'mac-schedule-cron', '2026-12-08T12:00:00.000Z', {
  replaceDefinitions: false, action: 'schedule.fixed_refresh', actorType: 'system',
}) as unknown as Statement[];
assert.equal(cronBatch.at(-1)?.values[1], 'system');
const migrations = (await readdir(resolve('migrations'))).filter((name) => name.endsWith('.sql')).sort();
const refreshSqlInput = JSON.stringify({
  migrations: await Promise.all(migrations.map(async (name) => ({ name, sql: await readFile(resolve('migrations', name), 'utf8') }))),
  batches: [db.batches[0], refreshDb.batches[0], cronBatch].map((batch) => batch.map((statement) => ({ sql: statement.sql, values: statement.values }))),
});
const refreshSql = String.raw`import json, sqlite3, sys
payload=json.load(sys.stdin)
db=sqlite3.connect(':memory:')
db.execute('PRAGMA foreign_keys=ON')
for migration in payload['migrations']: db.executescript(migration['sql'])
db.execute("INSERT INTO users (id,identity_provider,provider_subject,role,verified_at) VALUES ('u1','test','sub1','member','2026-01-01T00:00:00Z')")
with db:
  for batch in payload['batches']:
    for item in batch: db.execute(item['sql'], item['values'])
counts={name:db.execute('SELECT COUNT(*) FROM '+name).fetchone()[0] for name in ('schedule_sources','schedule_rules','schedule_exceptions','audit_logs')}
rule_ref=db.execute("SELECT rule_source_record_id FROM schedule_exceptions WHERE source_record_id='math-move'").fetchone()[0]
coverage=db.execute("SELECT coverage_start,coverage_end FROM schedule_sources WHERE space_id='M104'").fetchone()
calendar=db.execute("SELECT COUNT(*) FROM calendar_entries WHERE source='fixed'").fetchone()[0]
actors=db.execute("SELECT actor_type,COUNT(*) FROM audit_logs GROUP BY actor_type ORDER BY actor_type").fetchall()
print(json.dumps({'counts':counts,'rule_ref':rule_ref,'coverage':coverage,'calendar':calendar,'actors':actors}))`;
const refreshSqlResult = spawnSync('python3', ['-c', refreshSql], { input: refreshSqlInput, encoding: 'utf8' });
assert.equal(refreshSqlResult.status, 0, refreshSqlResult.stderr);
const refreshSqlState = JSON.parse(refreshSqlResult.stdout) as { counts: Record<string, number>; rule_ref: string; coverage: string[]; calendar: number; actors: Array<[string, number]> };
assert.deepEqual(refreshSqlState.counts, { schedule_sources: 1, schedule_rules: 2, schedule_exceptions: 2, audit_logs: 3 });
assert.equal(refreshSqlState.rule_ref, 'math');
assert.deepEqual(refreshSqlState.coverage, ['2026-12-08', '2026-12-14']);
assert.equal(refreshSqlState.calendar, 4, 'Replaying the same seven-day window must not duplicate calendar entries.');
assert.deepEqual(refreshSqlState.actors, [['system', 1], ['user', 2]], 'Scheduled refresh is audited as a system actor.');
console.log('M1 fixed schedule import/refresh PASS: recurrence persistence round-trip, odd/even anchor, moved-room projection, China timezone, deterministic revision, bounded coverage, admin/CSRF, and idempotent SQLite import/refresh batches.');
