import React, { useEffect, useState } from 'react';
import { dismissBootSplash } from '../../bootSplash';

type SessionResponse = { authenticated?: boolean; user?: { role: 'member' | 'admin' } | null; stagingLoginEnabled?: boolean };

function safeReturnPath(): string {
  const requested = new URLSearchParams(window.location.search).get('returnTo') ?? '/';
  return requested.startsWith('/') && !requested.startsWith('//') ? requested : '/';
}

export const LoginPage: React.FC = () => {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [roleMismatch, setRoleMismatch] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const returnTo = safeReturnPath();

  useEffect(() => {
    dismissBootSplash();
    document.title = '登录 · Moonshot Academy Campus';
    fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' }).then((response) => response.json() as Promise<SessionResponse>)
      .then((session) => {
        setEnabled(session.stagingLoginEnabled === true);
        if (session.authenticated && session.user) {
          if (!returnTo.startsWith('/admin') || session.user.role === 'admin') window.location.replace(returnTo);
          else setRoleMismatch(true);
        }
      }).catch(() => setEnabled(false));
  }, [returnTo]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/auth/staging-session', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ accessCode }),
      });
      const result = await response.json() as { error?: string; user?: { role?: string } };
      if (!response.ok) throw new Error(result.error === 'RATE_LIMITED' ? '尝试次数过多，请 15 分钟后再试。' : '登录密钥无效或 Staging 登录尚未配置。');
      if (returnTo.startsWith('/admin') && result.user?.role !== 'admin') {
        setRoleMismatch(true);
        setAccessCode('');
        setBusy(false);
        return;
      }
      window.location.replace(returnTo);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '暂时无法登录。');
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-dvh place-items-center bg-[radial-gradient(ellipse_at_top,#f7f8fa,#e1e6eb)] px-5 py-12 text-slate-900">
      <section className="w-full max-w-md rounded-3xl border border-white bg-white/90 p-8 shadow-xl">
        <a href="/" className="text-sm text-slate-500">← 返回校园地图</a>
        <h1 className="mt-8 text-3xl font-semibold">登录 MAC</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">Staging 测试身份仅用于隔离验收。输入由项目负责人分别配置的管理员或成员测试密钥；身份角色和测试账号由服务端密钥决定。</p>
        {enabled === false ? (
          <div className="mt-6 rounded-2xl bg-slate-100 p-4 text-sm leading-6 text-slate-700">{roleMismatch ? '当前会话是成员身份，此页面需要管理员权限。请先退出后使用管理员密钥登录。' : '学校身份登录尚未配置。测试身份只会在单独启用的 Staging 环境可用。'}</div>
        ) : (
          <>
          {roleMismatch && <p role="status" className="mt-5 rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-900">当前是成员身份；管理员页面需要管理员密钥。输入另一把 Staging 密钥即可切换身份。</p>}
          <form onSubmit={submit} className="mt-6 space-y-4">
            <label className="block text-sm font-medium">Staging 访问密钥
              <input autoComplete="current-password" type="password" required value={accessCode} onChange={(event) => setAccessCode(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-slate-600" />
            </label>
            {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
            <button disabled={busy || enabled === null} className="w-full rounded-xl bg-slate-900 px-4 py-3 font-medium text-white disabled:opacity-50">{busy ? '正在验证…' : '继续'}</button>
          </form>
          </>
        )}
        {roleMismatch && <button type="button" onClick={() => { void fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).then(() => window.location.reload()); }} className="mt-3 text-sm underline">退出当前身份</button>}
        <p className="mt-5 text-xs text-slate-500">此入口不会在 Production 创建或接受测试身份。</p>
      </section>
    </main>
  );
};
