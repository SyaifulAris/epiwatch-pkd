import { useState, type FormEvent } from 'react';
import { Database, FlaskConical, ShieldCheck } from 'lucide-react';
import type { Role } from '../lib/types';
import { DATA_MODE, useApp } from '../state/app';
import { ROLE_LABEL, ROLE_SCOPE } from '../lib/permissions';
import { Brand } from '../components/Layout';
import { Button, Input, Notice } from '../components/ui';

const ROLES: Role[] = ['epid', 'cdc_mo', 'ppka', 'dho', 'sysadmin'];

export default function Login() {
  const { provider, chooseMode, setUser, t, lang, setLang } = useApp();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ username: '', password: '', otp: '' });
  const i = lang === 'en' ? 1 : 0;
  const go = async (input: Parameters<typeof provider.login>[0], m?: 'demo' | 'local') => {
    setBusy(true);
    setErr(null);
    try {
      const p = m ? chooseMode(m) : provider;
      setUser(await p.login(input));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    go(f);
  };
  return (
    <div className="safe-top flex min-h-screen items-center justify-center bg-gradient-to-br from-navy-900 via-navy-800 to-teal-900 p-4">
      <div className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900 sm:p-7">
        <div className="flex items-start justify-between gap-3">
          <Brand />
          <button onClick={() => setLang(lang === 'ms' ? 'en' : 'ms')} className="rounded-md border px-2 py-1 text-xs font-semibold dark:border-slate-700">{lang === 'ms' ? 'EN' : 'BM'}</button>
        </div>
        <h1 className="mt-5 text-xl font-bold text-navy-800 dark:text-white">EpiWatch PKD</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">{t('app.full')}</p>
        <p className="mt-1 text-xs font-medium italic text-teal-700 dark:text-teal-400">{t('app.tagline')}</p>
        <p className="mt-1 text-xs muted">{t('app.pkd')}</p>

        {DATA_MODE === 'demo' ? (
          <>
            <div className="mt-5 rounded-2xl border-2 border-teal-600 bg-teal-50 p-4 dark:bg-teal-950/30">
              <div className="flex items-center gap-2 text-base font-bold text-teal-900 dark:text-teal-200"><Database size={18} /> {i ? 'Real eNotifikasi data' : 'Data Sebenar eNotifikasi'}</div>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-[13px] text-slate-700 dark:text-slate-200">
                <li>{i ? 'Sign in to eNotifikasi yourself and export the notification list (Excel/CSV).' : 'Log masuk eNotifikasi sendiri dan eksport senarai notifikasi (Excel/CSV).'}</li>
                <li>{i ? 'Load the file here — dashboard, outbreak alerts, unregistered / no-action counts, daily report and ESRI map are computed instantly.' : 'Muat naik fail di sini — dashboard, amaran wabak, kes belum daftar / belum tindakan, laporan harian dan peta ESRI dikira serta-merta.'}</li>
                <li>{i ? 'Repeat at 0800H, 1300H, 1700H and 2330H (the app reminds you).' : 'Ulang pada 0800H, 1300H, 1700H dan 2330H (aplikasi akan memberi peringatan).'}</li>
              </ol>
              <p className="mt-2 text-[11px] text-teal-900 dark:text-teal-200">{i ? 'Processed on this device only: nothing is uploaded to any server and records are discarded when the app is closed. Your eNotifikasi password is never entered into EpiWatch.' : 'Diproses dalam peranti ini sahaja: tiada data dihantar ke mana-mana pelayan dan rekod dibuang apabila aplikasi ditutup. Kata laluan eNotifikasi anda tidak dimasukkan ke dalam EpiWatch.'}</p>
              <Button size="lg" className="mt-3 w-full" disabled={busy} onClick={() => go({ role: 'epid' }, 'local')}>{i ? 'Start with real data' : 'Mula — Data Sebenar'}</Button>
            </div>
            <details className="mt-4 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
              <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold"><FlaskConical size={16} className="text-amber-600" /> {i ? 'Demo / training (synthetic data)' : 'Demo / latihan (data sintetik)'}</summary>
              <Notice tone="amber" className="mt-3">{t('demo.banner')}</Notice>
              <p className="mt-3 text-sm font-medium">{t('login.demo_pick')}</p>
              <div className="mt-2 grid gap-2">
                {ROLES.map((r) => (
                  <button key={r} disabled={busy} onClick={() => go({ role: r }, 'demo')} className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-left transition hover:border-teal-600 hover:bg-teal-50 dark:border-slate-700 dark:hover:bg-slate-800">
                    <ShieldCheck size={18} className="mt-0.5 shrink-0 text-teal-700" />
                    <span>
                      <span className="block text-sm font-semibold">{ROLE_LABEL[r][i]}</span>
                      <span className="block text-xs muted">{ROLE_SCOPE[r][i]}</span>
                    </span>
                  </button>
                ))}
              </div>
            </details>
          </>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-3">
            <Input label={t('login.username')} autoComplete="username" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} required />
            <Input label={t('login.password')} type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
            <Input label={t('login.otp')} inputMode="numeric" autoComplete="one-time-code" value={f.otp} onChange={(e) => setF({ ...f, otp: e.target.value })} />
            <Button type="submit" size="lg" className="w-full" disabled={busy}>{t('login.submit')}</Button>
          </form>
        )}
        {err && <Notice tone="red" className="mt-3">{err}</Notice>}
        <p className="mt-5 border-t pt-3 text-[11px] muted dark:border-slate-800">{t('login.notice')}</p>
      </div>
    </div>
  );
}
