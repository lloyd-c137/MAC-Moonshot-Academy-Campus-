export interface StagingAuthConfig {
  MAC_ENV?: string;
  STAGING_ADMIN_LOGIN_SECRET?: string;
  STAGING_MEMBER_LOGIN_SECRET?: string;
  STAGING_MEMBER2_LOGIN_SECRET?: string;
}

export function stagingLoginEnabled(env: StagingAuthConfig): boolean {
  const admin = env.STAGING_ADMIN_LOGIN_SECRET;
  const member = env.STAGING_MEMBER_LOGIN_SECRET;
  const member2 = env.STAGING_MEMBER2_LOGIN_SECRET;
  const required = [admin, member].filter((value): value is string => Boolean(value));
  if (member2) required.push(member2);
  return env.MAC_ENV === 'staging' && Boolean(admin && member && required.every((value) => value.length >= 32) && new Set(required).size === required.length);
}
