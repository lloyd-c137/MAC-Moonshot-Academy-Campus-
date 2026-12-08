import { hashCredentialForStorage } from './auth';

export function newDeviceToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export async function issueDeviceCredential(token: string): Promise<string> {
  return hashCredentialForStorage(token);
}
