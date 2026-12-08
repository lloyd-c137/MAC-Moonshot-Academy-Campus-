import assert from 'node:assert/strict';
import { onRequestGet } from '../functions/api/tab/week12';

const response = await onRequestGet({
  request: new Request('https://mac.moonshotacademy.space/api/tab/week12?room=M102&date=2026-11-02'),
});
assert.equal(response.status, 410, 'historical Week 12 data must never be served as a current schedule');
assert.match(response.headers.get('cache-control') ?? '', /no-store/);
assert.equal((await response.json() as { error: string }).error, 'HISTORICAL_SCHEDULE_ENDPOINT_RETIRED');
console.log('Historical Week 12 endpoint retirement PASS.');
