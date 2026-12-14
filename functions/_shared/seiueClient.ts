export interface SeiueConfig {
  clientId?: string;
  clientSecret?: string;
  schoolId?: string;
  permissionScope?: string;
  /** Explicit upstream type -> MAC calendar type map. Unknown upstream types fail closed. */
  typeMap?: Readonly<Record<string, 'course' | 'event' | 'closure'>>;
}

export interface SeiuePlaceEvent {
  type: string;
  start_time: string;
  end_time: string;
  title: string;
  place_id: number;
}

export class SeiueClientError extends Error {
  constructor(readonly code: 'SEIUE_CONFIG_INVALID' | 'SEIUE_AUTH_FAILED' | 'SEIUE_UPSTREAM_UNAVAILABLE' | 'SEIUE_RESPONSE_INVALID' | 'SEIUE_TYPE_MAP_REQUIRED' | 'SEIUE_EVENT_TYPE_UNMAPPED') {
    super(code);
  }
}

export function mapSeiueCalendarType(config: SeiueConfig, upstreamType: string): 'course' | 'event' | 'closure' {
  const mapped = config.typeMap?.[upstreamType];
  if (mapped !== 'course' && mapped !== 'event' && mapped !== 'closure') throw new SeiueClientError('SEIUE_EVENT_TYPE_UNMAPPED');
  return mapped;
}

type TokenCacheEntry = { accessToken: string; expiresAt: number };
const tokenCache = new Map<string, TokenCacheEntry>();
const tokenFlights = new Map<string, Promise<TokenCacheEntry>>();
const BASE_URL = 'https://open.seiue.com';
const MAX_TOKEN_BYTES = 32 * 1024;
const MAX_EVENTS_BYTES = 2 * 1024 * 1024;

function requiredConfig(config: SeiueConfig) {
  const { clientId, clientSecret, schoolId, permissionScope } = config;
  if (!clientId?.trim() || !clientSecret || !/^\d+$/.test(schoolId ?? '') || !permissionScope?.trim() || /[\r\n]/.test(permissionScope)) {
    throw new SeiueClientError('SEIUE_CONFIG_INVALID');
  }
  return { clientId: clientId.trim(), clientSecret, schoolId: schoolId!, permissionScope: permissionScope.trim() };
}

async function boundedJson(response: Response, maxBytes: number): Promise<unknown> {
  const declaredLength = Number(response.headers.get('content-length') ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) throw new SeiueClientError('SEIUE_RESPONSE_INVALID');
  const reader = response.body?.getReader();
  if (!reader) throw new SeiueClientError('SEIUE_RESPONSE_INVALID');
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    length += next.value.byteLength;
    if (length > maxBytes) {
      await reader.cancel();
      throw new SeiueClientError('SEIUE_RESPONSE_INVALID');
    }
    chunks.push(next.value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown; }
  catch { throw new SeiueClientError('SEIUE_RESPONSE_INVALID'); }
}

async function requestToken(config: ReturnType<typeof requiredConfig>, fetcher: typeof fetch, now: number): Promise<TokenCacheEntry> {
  let response: Response;
  try {
    response = await fetcher(`${BASE_URL}/api/v3/oauth/tokens`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        grant_type: 'client_credentials',
        client_id: config.clientId,
        client_secret: config.clientSecret,
        scope: `school.${config.schoolId} ${config.permissionScope}`,
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch { throw new SeiueClientError('SEIUE_UPSTREAM_UNAVAILABLE'); }
  if (!response.ok) throw new SeiueClientError(response.status === 400 || response.status === 401 ? 'SEIUE_AUTH_FAILED' : 'SEIUE_UPSTREAM_UNAVAILABLE');
  const payload = await boundedJson(response, MAX_TOKEN_BYTES) as Record<string, unknown>;
  if (payload.token_type !== 'Bearer' || typeof payload.access_token !== 'string' || payload.access_token.length < 16 || payload.access_token.length > 16_384 ||
      typeof payload.expires_in !== 'number' || !Number.isFinite(payload.expires_in) || payload.expires_in <= 0) throw new SeiueClientError('SEIUE_RESPONSE_INVALID');
  const lifetimeMs = payload.expires_in * 1000;
  const safetyMs = Math.min(300_000, Math.floor(lifetimeMs * 0.05));
  return { accessToken: payload.access_token, expiresAt: now + lifetimeMs - safetyMs };
}

async function accessToken(config: SeiueConfig, fetcher: typeof fetch, now: () => number): Promise<{ key: string; token: string }> {
  const normalized = requiredConfig(config);
  const key = `${normalized.clientId}\u0000${normalized.schoolId}\u0000${normalized.permissionScope}`;
  const cached = tokenCache.get(key);
  if (cached && cached.expiresAt > now() + 5_000) return { key, token: cached.accessToken };
  let flight = tokenFlights.get(key);
  if (!flight) {
    flight = requestToken(normalized, fetcher, now()).then((entry) => {
      tokenCache.set(key, entry);
      return entry;
    }).finally(() => tokenFlights.delete(key));
    tokenFlights.set(key, flight);
  }
  const entry = await flight;
  return { key, token: entry.accessToken };
}

function validateEvents(value: unknown, expectedPlaceId: number): SeiuePlaceEvent[] {
  if (!Array.isArray(value) || value.length > 10_000) throw new SeiueClientError('SEIUE_RESPONSE_INVALID');
  return value.map((item) => {
    if (!item || typeof item !== 'object') throw new SeiueClientError('SEIUE_RESPONSE_INVALID');
    const event = item as Record<string, unknown>;
    if (typeof event.type !== 'string' || !event.type.trim() || event.type.length > 160 ||
        typeof event.start_time !== 'string' || typeof event.end_time !== 'string' ||
        typeof event.title !== 'string' || !event.title.trim() || event.title.length > 500 ||
        !Number.isSafeInteger(event.place_id) || event.place_id !== expectedPlaceId) throw new SeiueClientError('SEIUE_RESPONSE_INVALID');
    return { type: event.type, start_time: event.start_time, end_time: event.end_time, title: event.title, place_id: event.place_id as number };
  });
}

export class SeiueClient {
  constructor(private readonly fetcher: typeof fetch = fetch, private readonly now: () => number = Date.now) {}

  async getPlaceEvents(config: SeiueConfig, placeId: number, startTime: string, endTime: string): Promise<SeiuePlaceEvent[]> {
    if (!Number.isSafeInteger(placeId) || placeId <= 0 || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(startTime) || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(endTime) || startTime >= endTime) {
      throw new SeiueClientError('SEIUE_CONFIG_INVALID');
    }
    const normalized = requiredConfig(config);
    const url = new URL(`${BASE_URL}/api/v3/calendar/places/${placeId}/events`);
    url.searchParams.set('start_time', startTime);
    url.searchParams.set('end_time', endTime);
    let bearer = await accessToken(normalized, this.fetcher, this.now);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let response: Response;
      try {
        response = await this.fetcher(url, { headers: { authorization: `Bearer ${bearer.token}`, 'x-school-id': normalized.schoolId, accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
      } catch { throw new SeiueClientError('SEIUE_UPSTREAM_UNAVAILABLE'); }
      if (response.status === 401 && attempt === 0) {
        tokenCache.delete(bearer.key);
        bearer = await accessToken(normalized, this.fetcher, this.now);
        continue;
      }
      if (!response.ok) throw new SeiueClientError(response.status === 401 || response.status === 403 ? 'SEIUE_AUTH_FAILED' : 'SEIUE_UPSTREAM_UNAVAILABLE');
      return validateEvents(await boundedJson(response, MAX_EVENTS_BYTES), placeId);
    }
    throw new SeiueClientError('SEIUE_AUTH_FAILED');
  }
}
