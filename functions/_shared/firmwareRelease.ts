export interface SignedFirmwareMetadata {
  version: string;
  hardware_model: string;
  sha256: string;
  byte_length: number;
  minimum_version: string | null;
  signing_key_id: string;
}

/** Stable cross-runtime payload signed by the release key; the SHA-256 binds the binary bytes. */
export function firmwareReleaseSigningPayload(release: SignedFirmwareMetadata): string {
  return `MAC-FIRMWARE-RELEASE-V1\nversion=${release.version}\nhardware_model=${release.hardware_model}\nsha256=${release.sha256}\nbyte_length=${release.byte_length}\nminimum_version=${release.minimum_version ?? ''}\nsigning_key_id=${release.signing_key_id}\n`;
}
