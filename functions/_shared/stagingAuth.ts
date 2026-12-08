export interface StagingAuthConfig {
  MAC_ENV?: string;
  STAGING_ADMIN_LOGIN_SECRET?: string;
  STAGING_MEMBER_LOGIN_SECRET?: string;
}

export function stagingLoginEnabled(env: StagingAuthConfig): boolean {
  const admin = env.STAGING_ADMIN_LOGIN_SECRET;
  const member = env.STAGING_MEMBER_LOGIN_SECRET;
  return env.MAC_ENV === 'staging' && Boolean(admin && member && admin.length >= 32 && member.length >= 32 && admin !== member);
}
