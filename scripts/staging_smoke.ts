const base = process.env.MAC_STAGING_URL?.replace(/\/$/, '');
if (!base || !/^https:\/\//.test(base)) throw new Error('Set MAC_STAGING_URL to the isolated HTTPS staging origin.');

async function request(path: string, expected: number | number[]) {
  const response = await fetch(`${base}${path}`, { redirect: 'manual', signal: AbortSignal.timeout(12_000) });
  const accepted = Array.isArray(expected) ? expected : [expected];
  if (!accepted.includes(response.status)) throw new Error(`${path}: expected HTTP ${accepted.join('/')} but received ${response.status}`);
  return response;
}

const page = await request('/', 200);
if (!(page.headers.get('content-type') ?? '').includes('text/html')) throw new Error('Staging root did not return HTML.');
const auth = await request('/api/auth/me', 200);
const authState = await auth.json() as { authenticated?: unknown; stagingLoginEnabled?: unknown };
if (authState.authenticated !== false) throw new Error('Unauthenticated smoke request unexpectedly established a session.');
const admin = await request('/api/admin/devices', 401);
if (!admin) throw new Error('Admin authorization request failed.');
const device = await request('/api/devices/me/config', 401);
if (!device) throw new Error('Device authorization request failed.');
console.log(`Staging read-only smoke PASS: HTTPS page, auth state (${String(authState.stagingLoginEnabled)}), unauthenticated Admin and Device APIs fail closed.`);
