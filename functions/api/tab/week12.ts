interface PagesRequestContext {
  request: Request;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });
}

export async function onRequestGet(_context: PagesRequestContext): Promise<Response> {
  return json({ error: 'HISTORICAL_SCHEDULE_ENDPOINT_RETIRED', currentSchedule: '/api/spaces/:id/snapshot' }, 410);
}
