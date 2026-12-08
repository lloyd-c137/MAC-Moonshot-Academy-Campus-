import assert from 'node:assert/strict';
import { mapSeiueCalendarType, SeiueClient } from '../functions/_shared/seiueClient';
import { buildSeiueCalendarEntries } from '../functions/_shared/seiueScheduleSync';

const calls: Array<{ url: string; init: RequestInit }> = [];
const fetcher: typeof fetch = async (input, init = {}) => {
  const url = String(input);
  calls.push({ url, init });
  if (url.endsWith('/api/v3/oauth/tokens')) return Response.json({ token_type: 'Bearer', access_token: 'fixture-access-token-long-enough', expires_in: 3600 });
  return Response.json([{ type: 'lesson', title: 'Studio', start_time: '2026-12-08 09:00:00', end_time: '2026-12-08 09:45:00', place_id: 2401 }]);
};
const config = { clientId: 'fixture-client', clientSecret: 'fixture-secret', schoolId: '42', permissionScope: 'calendar:read', typeMap: { lesson: 'course' as const } };
const client = new SeiueClient(fetcher, () => Date.parse('2026-12-08T00:00:00Z'));
const events = await client.getPlaceEvents(config, 2401, '2026-12-08 00:00:00', '2026-12-09 00:00:00');
assert.equal(events.length, 1);
assert.equal(mapSeiueCalendarType(config, events[0].type), 'course');
assert.equal(calls.length, 2, 'one OAuth token request and one event request');
assert.equal(calls[0].url, 'https://open.seiue.com/api/v3/oauth/tokens');
assert.match(String(calls[0].init.body), /"scope":"school\.42 calendar:read"/);
assert.match(calls[1].url, /\/api\/v3\/calendar\/places\/2401\/events\?/);
assert.equal(new Headers(calls[1].init.headers).get('authorization'), 'Bearer fixture-access-token-long-enough');
assert.equal(new Headers(calls[1].init.headers).get('x-school-id'), '42');
await client.getPlaceEvents(config, 2401, '2026-12-08 00:00:00', '2026-12-09 00:00:00');
assert.equal(calls.filter((call) => call.url.endsWith('/api/v3/oauth/tokens')).length, 1, 'reuses the unexpired access token');

assert.throws(() => mapSeiueCalendarType(config, 'unknown'), /SEIUE_EVENT_TYPE_UNMAPPED/);

const sourceFixture = [{ type: 'lesson', title: 'Studio', start_time: '2026-12-08 09:00:00', end_time: '2026-12-08 09:45:00', place_id: 2401 }];
const firstProjection = await buildSeiueCalendarEntries('M123', 2401, sourceFixture, config);
const repeatedProjection = await buildSeiueCalendarEntries('M123', 2401, sourceFixture, config);
assert.deepEqual(repeatedProjection, firstProjection, 'the same upstream snapshot produces deterministic IDs and revision');
assert.equal(firstProjection.entries[0].starts_at, '2026-12-08T01:00:00.000Z', 'SEIUE local timestamps normalize to Shanghai/UTC instants');
assert.equal(firstProjection.entries[0].source, 'seiue');
assert.equal(firstProjection.entries[0].blocks_booking, 1);
await assert.rejects(() => buildSeiueCalendarEntries('M123', 2401, [{ ...sourceFixture[0], type: 'unexpected' }], config), /SEIUE_EVENT_TYPE_UNMAPPED/);
await assert.rejects(() => buildSeiueCalendarEntries('M123', 2401, [{ ...sourceFixture[0], start_time: '2026-02-31 09:00:00' }], config), /SEIUE_RESPONSE_INVALID/);

console.log('SEIUE contract fixture passed: OAuth request/response, headers, date range, token cache, runtime validation, deterministic projection, explicit type map and timezone normalization.');
