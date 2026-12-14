import React, { useEffect, useState } from 'react';

type User = { id: string; role: 'member' | 'admin' };
type SessionResponse = { authenticated?: boolean; user?: User | null; stagingLoginEnabled?: boolean };

export const SessionGate: React.FC<{ requiredRole?: User['role']; children: React.ReactNode }> = ({ requiredRole, children }) => {
  const [state, setState] = useState<'loading' | 'allowed' | 'forbidden' | 'unavailable'>('loading');
  useEffect(() => {
    let active = true;
    fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' }).then(async (response) => {
      if (!response.ok) throw new Error('AUTH_UNAVAILABLE');
      return response.json() as Promise<SessionResponse>;
    }).then((session) => {
      if (!active) return;
      if (session.authenticated && session.user) {
        if (!requiredRole || session.user.role === requiredRole || session.user.role === 'admin') setState('allowed');
        else setState('forbidden');
        return;
      }
      const returnTo = `${window.location.pathname}${window.location.search}`;
      window.location.replace(`/login?returnTo=${encodeURIComponent(returnTo)}`);
    }).catch(() => {
      if (active) setState('unavailable');
    });
    return () => { active = false; };
  }, [requiredRole]);

  if (state === 'loading') return <main className="grid min-h-dvh place-items-center bg-[#edf0f3] text-sm text-slate-600">正在验证 MAC 会话…</main>;
  if (state === 'forbidden') return <main className="grid min-h-dvh place-items-center bg-[#edf0f3] p-6 text-center text-slate-700"><div>此页面需要管理员权限。<div className="mt-4 flex justify-center gap-4"><a className="underline" href="/">返回校园地图</a><button className="underline" onClick={() => { void fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).then(() => window.location.assign('/login?returnTo=%2Fadmin')); }}>退出成员身份</button></div></div></main>;
  if (state === 'unavailable') return <main className="grid min-h-dvh place-items-center bg-[#edf0f3] p-6 text-center text-slate-700">身份服务暂不可用，请稍后重试。</main>;
  return <>{children}</>;
};
