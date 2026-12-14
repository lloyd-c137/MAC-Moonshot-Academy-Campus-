import type { SeiueConfig } from './seiueClient';

export function seiueConfigFromEnvironment(env: {
  SEIUE_CLIENT_ID?: unknown; SEIUE_CLIENT_SECRET?: unknown; SEIUE_SCHOOL_ID?: unknown;
  SEIUE_PERMISSION_SCOPE?: unknown; SEIUE_TYPE_MAP_JSON?: unknown;
}): SeiueConfig {
  let typeMap: Record<string, 'course' | 'event' | 'closure'> | undefined;
  const rawTypeMap = env.SEIUE_TYPE_MAP_JSON;
  if (typeof rawTypeMap === 'string' && rawTypeMap.trim()) {
    try {
      const parsed = JSON.parse(rawTypeMap) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
      typeMap = {};
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (!key.trim() || (value !== 'course' && value !== 'event' && value !== 'closure')) throw new Error();
        typeMap[key] = value;
      }
    } catch { typeMap = undefined; }
  }
  return {
    clientId: typeof env.SEIUE_CLIENT_ID === 'string' ? env.SEIUE_CLIENT_ID : undefined,
    clientSecret: typeof env.SEIUE_CLIENT_SECRET === 'string' ? env.SEIUE_CLIENT_SECRET : undefined,
    schoolId: typeof env.SEIUE_SCHOOL_ID === 'string' ? env.SEIUE_SCHOOL_ID : undefined,
    permissionScope: typeof env.SEIUE_PERMISSION_SCOPE === 'string' ? env.SEIUE_PERMISSION_SCOPE : undefined,
    typeMap,
  };
}
