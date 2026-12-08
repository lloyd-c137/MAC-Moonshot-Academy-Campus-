export function parseFirmwareVersion(value: string): [number, number, number] | null {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(value);
  if (!match) return null;
  const parts = match.slice(1).map(Number);
  if (parts.some((part) => !Number.isSafeInteger(part) || part > 0xFFFFFFFF)) return null;
  return parts as [number, number, number];
}

export function compareFirmwareVersions(left: string, right: string): number | null {
  const a = parseFirmwareVersion(left);
  const b = parseFirmwareVersion(right);
  if (!a || !b) return null;
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] > b[index] ? 1 : -1;
  }
  return 0;
}
