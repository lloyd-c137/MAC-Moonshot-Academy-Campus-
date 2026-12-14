import assert from 'node:assert/strict';
import { createHash, createPublicKey, generateKeyPairSync, verify } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { firmwareReleaseSigningPayload } from '../functions/_shared/firmwareRelease';
import { packageFirmwareRelease } from './package_tab_firmware_release';

const temporary = await mkdtemp(join(tmpdir(), 'mac-tab-release-'));
try {
  const firmwarePath = join(temporary, 'firmware.bin');
  const outputDirectory = join(temporary, 'release');
  const bytes = Buffer.from('test firmware image');
  await writeFile(firmwarePath, bytes);
  const { privateKey } = generateKeyPairSync('ed25519');
  const result = await packageFirmwareRelease({
    firmwarePath, outputDirectory, version: '1.2.3', hardwareModel: 'esp32l-f53',
    signingKeyId: 'test-key', minimumVersion: '1.0.0', signingKeyPem: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
  });
  const signedBytes = Buffer.from(firmwareReleaseSigningPayload(result));
  const publicKey = createPublicKey({ key: Buffer.from(`302a300506032b6570032100${result.public_key_hex}`, 'hex'), format: 'der', type: 'spki' });
  assert.equal(verify(null, signedBytes, publicKey, Buffer.from(result.signature, 'base64')), true);
  assert.equal(result.sha256, createHash('sha256').update(bytes).digest('hex'));
  assert.deepEqual(await readFile(join(outputDirectory, 'firmware.bin')), bytes);
  assert.equal((await readFile(join(outputDirectory, 'release.json'), 'utf8')).includes('BEGIN PRIVATE KEY'), false);
  const oversizedPath = join(temporary, 'oversized.bin');
  await writeFile(oversizedPath, Buffer.alloc(1_310_721));
  await assert.rejects(() => packageFirmwareRelease({
    firmwarePath: oversizedPath, outputDirectory: join(temporary, 'oversized-release'), version: '1.2.4',
    hardwareModel: 'esp32l-f53', signingKeyId: 'test-key', signingKeyPem: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
  }), /OTA slot/);
  await assert.rejects(() => packageFirmwareRelease({
    firmwarePath, outputDirectory, version: '1.2.4', hardwareModel: 'esp32l-f53', signingKeyId: 'test-key',
    signingKeyPem: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
  }), /EEXIST/);
  console.log('M5 firmware release package PASS: Ed25519 canonical metadata signature, artifact hash, slot bound, and no private-key export.');
} finally {
  await rm(temporary, { recursive: true, force: true });
}
