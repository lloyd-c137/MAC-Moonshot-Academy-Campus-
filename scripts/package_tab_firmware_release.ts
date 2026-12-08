import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { firmwareReleaseSigningPayload } from '../functions/_shared/firmwareRelease';
import { compareFirmwareVersions, parseFirmwareVersion } from '../functions/_shared/firmwareVersion';

const MAX_OTA_IMAGE_BYTES = 1_310_720;
export interface ReleasePackageOptions {
  firmwarePath: string;
  outputDirectory: string;
  version: string;
  hardwareModel: string;
  signingKeyId: string;
  minimumVersion?: string;
  signingKeyPem: string;
}
export interface ReleasePackageMetadata {
  version: string;
  hardware_model: string;
  sha256: string;
  signature: string;
  signature_algorithm: 'ed25519';
  signing_key_id: string;
  minimum_version: string | null;
  byte_length: number;
  public_key_base64: string;
  public_key_hex: string;
}

export async function packageFirmwareRelease(options: ReleasePackageOptions): Promise<ReleasePackageMetadata> {
  if (!parseFirmwareVersion(options.version) || !/^[A-Za-z0-9._-]{1,80}$/.test(options.hardwareModel) ||
      !/^[A-Za-z0-9._-]{1,80}$/.test(options.signingKeyId) ||
      (options.minimumVersion !== undefined && compareFirmwareVersions(options.version, options.minimumVersion) !== 1)) {
    throw new Error('Invalid release version, hardware model, signing key ID, or minimum version.');
  }
  const image = await readFile(options.firmwarePath);
  if (!image.byteLength || image.byteLength > MAX_OTA_IMAGE_BYTES) throw new Error(`Firmware must fit the ${MAX_OTA_IMAGE_BYTES}-byte OTA slot.`);
  const privateKey = createPrivateKey(options.signingKeyPem);
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('OTA signing key must be Ed25519.');
  const publicKey = createPublicKey(privateKey);
  const publicDer = publicKey.export({ format: 'der', type: 'spki' });
  const publicRaw = publicDer.subarray(publicDer.byteLength - 32);
  const sha256 = createHash('sha256').update(image).digest('hex');
  const unsigned = {
    version: options.version,
    hardware_model: options.hardwareModel,
    sha256,
    byte_length: image.byteLength,
    minimum_version: options.minimumVersion ?? null,
    signing_key_id: options.signingKeyId,
  };
  const payload = firmwareReleaseSigningPayload(unsigned);
  const signatureBytes = sign(null, Buffer.from(payload, 'utf8'), privateKey);
  if (!verify(null, Buffer.from(payload, 'utf8'), publicKey, signatureBytes)) throw new Error('Local release signature self-check failed.');
  const metadata: ReleasePackageMetadata = {
    ...unsigned,
    signature: signatureBytes.toString('base64'),
    signature_algorithm: 'ed25519',
    public_key_base64: publicRaw.toString('base64'),
    public_key_hex: publicRaw.toString('hex'),
  };
  await mkdir(dirname(options.outputDirectory), { recursive: true });
  await mkdir(options.outputDirectory);
  try {
    await writeFile(`${options.outputDirectory}/firmware.bin`, image, { flag: 'wx', mode: 0o644 });
    await writeFile(`${options.outputDirectory}/release.json`, `${JSON.stringify(metadata, null, 2)}\n`, { flag: 'wx', mode: 0o644 });
  } catch (error) {
    await rm(options.outputDirectory, { recursive: true, force: true });
    throw error;
  }
  return metadata;
}

function cliOptions(argv: string[]) {
  const result: Record<string, string> = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!key.startsWith('--') || !argv[index + 1] || argv[index + 1].startsWith('--')) throw new Error('Options must use --name value pairs.');
    result[key.slice(2)] = argv[++index];
  }
  return result;
}

if (process.argv[1]?.endsWith('package_tab_firmware_release.ts')) {
  const args = cliOptions(process.argv.slice(2));
  const signingKeyPem = process.env.TAB_OTA_SIGNING_KEY_PEM;
  if (!signingKeyPem) throw new Error('Set TAB_OTA_SIGNING_KEY_PEM through the approved secret provider; the key is never read from a repo file or printed.');
  const metadata = await packageFirmwareRelease({
    firmwarePath: args.firmware ?? '', outputDirectory: args.out ?? '', version: args.version ?? '',
    hardwareModel: args['hardware-model'] ?? '', signingKeyId: args['key-id'] ?? '',
    minimumVersion: args['minimum-version'], signingKeyPem,
  });
  console.log(`Signed firmware package ${metadata.version} (${metadata.byte_length} bytes, sha256 ${metadata.sha256}).`);
}
