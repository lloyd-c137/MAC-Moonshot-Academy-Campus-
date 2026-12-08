export type UserRole = 'member' | 'admin';
export type Actor =
  | { type: 'user'; id: string; role: UserRole }
  | { type: 'device'; id: string; spaceId: string | null; bindingRevision: number | null };

interface D1Result<T> { results: T[] }
interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<D1Result<T>>;
  run(): Promise<{ success: boolean; meta?: { changes?: number } }>;
}
export interface AuthDatabase {
  prepare(sql: string): D1Statement;
  batch?(statements: D1Statement[]): Promise<Array<{ success: boolean; meta?: { changes?: number } }>>;
}
export interface AuthEnvironment { DB?: AuthDatabase }

const encoder = new TextEncoder();
const hex = (bytes: Uint8Array) => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

async function digestToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(token));
  return hex(new Uint8Array(digest));
}

function cookieValue(header: string | null, name: string): string | null {
  for (const item of header?.split(';') ?? []) {
    const [key, ...value] = item.trim().split('=');
    if (key === name) return value.join('=') || null;
  }
  return null;
}

/** Resolves only opaque, hashed credentials stored by the trusted server. There is no fixture or public write bypass. */
export async function authenticateRequest(request: Request, env: AuthEnvironment, now = new Date()): Promise<Actor | null> {
  if (!env.DB) return null;
  const bearer = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (bearer) {
    const tokenHash = await digestToken(bearer);
    const row = await env.DB.prepare(`
      SELECT d.id, b.space_id, b.binding_revision
      FROM device_credentials c
      JOIN devices d ON d.id = c.device_id AND d.state = 'active'
      LEFT JOIN device_bindings b ON b.device_id = d.id AND b.revoked_at IS NULL
      WHERE c.token_hash = ? AND c.revoked_at IS NULL AND (c.expires_at IS NULL OR c.expires_at > ?)
      LIMIT 1
    `).bind(tokenHash, now.toISOString()).first<{ id: string; space_id: string | null; binding_revision: number | null }>();
    return row ? { type: 'device', id: row.id, spaceId: row.space_id, bindingRevision: row.binding_revision } : null;
  }

  const token = cookieValue(request.headers.get('cookie'), 'mac_session');
  if (!token) return null;
  const tokenHash = await digestToken(token);
  const row = await env.DB.prepare(`
    SELECT u.id, u.role
    FROM user_sessions s
    JOIN users u ON u.id = s.user_id AND u.state = 'active' AND u.verified_at IS NOT NULL
    WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
    LIMIT 1
  `).bind(tokenHash, now.toISOString()).first<{ id: string; role: UserRole }>();
  if (!row || (row.role !== 'member' && row.role !== 'admin')) return null;
  return { type: 'user', id: row.id, role: row.role };
}

/** Anonymous users can only read explicitly public active spaces; a device is constrained to its current binding. */
export function canReadSpace(actor: Actor | null, spaceId: string, publicReadable: boolean, active = true): boolean {
  if (!active) return false;
  if (!actor) return publicReadable;
  if (actor.type === 'device') return actor.spaceId === spaceId;
  return actor.role === 'member' || actor.role === 'admin';
}

export function canManage(actor: Actor | null): actor is { type: 'user'; id: string; role: 'admin' } {
  return actor?.type === 'user' && actor.role === 'admin';
}

export function canBook(actor: Actor | null): actor is { type: 'user'; id: string; role: 'member' | 'admin' } {
  return actor?.type === 'user' && (actor.role === 'member' || actor.role === 'admin');
}

/** Cookie-authenticated mutations require an exact same-origin Origin header to prevent CSRF. */
export function isSameOriginMutation(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try { return new URL(origin).origin === new URL(request.url).origin; }
  catch { return false; }
}

export async function hashCredentialForStorage(token: string): Promise<string> {
  if (token.length < 32) throw new Error('Credentials must be at least 32 characters long');
  return digestToken(token);
}
