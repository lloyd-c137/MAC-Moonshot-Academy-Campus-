import { authenticateRequest, type AuthEnvironment, type Actor } from './auth';
import { firmwareReleaseSigningPayload, type SignedFirmwareMetadata } from './firmwareRelease';

export type DeviceActor = Extract<Actor, { type: 'device' }>;
export type BoundDeviceActor = Omit<DeviceActor, 'spaceId'> & { spaceId: string };

export interface DeviceApiEnvironment extends AuthEnvironment {
  FRAMES?: {
    get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer>; httpMetadata?: { contentType?: string } } | null>;
    put?(key: string, value: ArrayBuffer | ArrayBufferView, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  };
  DISPLAY_FONT_OBJECT_KEY?: string;
  DISPLAY_FONT_FAMILY?: string;
  FIRMWARE?: {
    get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  };
  OTA_PUBLIC_KEY?: string;
  OTA_SIGNING_KEY_ID?: string;
}

export function jsonResponse(body: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store, max-age=0', 'x-content-type-options': 'nosniff' });
  new Headers(extraHeaders).forEach((value, key) => headers.set(key, value));
  return new Response(JSON.stringify(body), {
    status,
    headers,
  });
}

export async function boundDevice(request: Request, env: DeviceApiEnvironment): Promise<BoundDeviceActor | null> {
  const actor = await authenticateRequest(request, env);
  return actor?.type === 'device' && actor.spaceId && actor.bindingRevision !== null
    ? { ...actor, spaceId: actor.spaceId, bindingRevision: actor.bindingRevision }
    : null;
}

export function shanghaiDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function nextDate(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

export const toEffectiveTime = (date: string, value: string) => value === '24:00'
  ? `${nextDate(date)}T00:00:00+08:00`
  : `${date}T${value}:00+08:00`;

export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map((value) => value.toString(16).padStart(2, '0')).join('');
}

function decodeBase64(value: string): ArrayBuffer {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}

export async function verifyFirmwareSignature(bytes: ArrayBuffer, signatureBase64: string, publicKeyBase64: string): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey('raw', decodeBase64(publicKeyBase64), { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'Ed25519' }, key, decodeBase64(signatureBase64), bytes);
  } catch { return false; }
}

export async function verifyFirmwareReleaseSignature(release: SignedFirmwareMetadata, signatureBase64: string, publicKeyBase64: string): Promise<boolean> {
  return verifyFirmwareSignature(new TextEncoder().encode(firmwareReleaseSigningPayload(release)).buffer as ArrayBuffer, signatureBase64, publicKeyBase64);
}
