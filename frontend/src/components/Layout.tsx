import { useEffect, useState, type FormEvent } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity, AlertCircle, BarChart3, Bell, BellRing, CalendarRange, ClipboardList, Clock, FileText, Hospital, LayoutDashboard,
  ListChecks, LogOut, Map as MapIcon, Menu, Moon, RefreshCw, Search, Settings2, ShieldAlert, Siren, Sun, Upload, Users, X, type LucideIcon
} from 'lucide-react';
import { useApp } from '../state/app';
import { HOUR, dayName, epiWeek, fmtDateLong, klDate, klDateTime, klHourLabel, klTime } from '../lib/time';
import { ROLE_LABEL, type Permission } from '../lib/permissions';
import { cn } from '../lib/utils';
import { AlertPopup } from './AlertPopup';

const LOCAL_BANNER: [string, string] = [
  'Mod Data Sebenar — data eksport eNotifikasi diproses dalam peranti ini sahaja; tiada data dihantar ke pelayan dan rekod dibuang apabila aplikasi ditutup. SULIT: jangan kongsi skrin atau eksport tanpa kebenaran.',
  'Real-data mode — the eNotifikasi export is processed on this device only; nothing is sent to any server and records are discarded when the app is closed. CONFIDENTIAL: do not share screens or exports without authorisation.'
];

export interface NavItem { to: string; key: string; icon: LucideIcon; perm?: Permission }
export const NAV: { group: string; items: NavItem[] }[] = [
  { group: 'navgroup.monitor', items: [{ to: '/', key: 'nav.dashboard', icon: LayoutDashboard }, { to: '/today', key: 'nav.today', icon: BellRing, perm: 'view_cases' }] },
  {
    group: 'navgroup.cases',
    items: [
      { to: '/cases', key: 'nav.cases', icon: ListChecks, perm: 'view_cases' },
      { to: '/cases/pending-registration', key: 'nav.pending_registration', icon: ClipboardList, perm: 'view_cases' },
      { to: '/cases/no-action', key: 'nav.no_action', icon: AlertCircle, perm: 'view_cases' },
      { to: '/cases/overdue', key: 'nav.overdue', icon: Clock, perm: 'view_cases' }
    ]
  },
  {
    group: 'navgroup.analysis',
    items: [
      { to: '/analytics', key: 'nav.analytics', icon: BarChart3, perm: 'view_analytics' },
      { to: '/gis', key: 'nav.gis', icon: MapIcon, perm: 'view_analytics' },
      { to: '/ews', key: 'nav.ews', icon: Siren, perm: 'view_ews' },
      { to: '/outbreaks', key: 'nav.outbreaks', icon: ShieldAlert, perm: 'view_ews' },
      { to: '/facilities', key: 'nav.facilities', icon: Hospital, perm: 'view_analytics' }
    ]
  },
  { group: 'navgroup.reports', items: [{ to: '/reports/daily', key: 'nav.daily_report', icon: FileText, perm: 'view_reports' }, { to: '/reports/weekly', key: 'nav.weekly_report', icon: CalendarRange, perm: 'view_reports' }] },
  { group: 'navgroup.admin', items: [{ to: '/sync', key: 'nav.sync', icon: RefreshCw }, { to: '/users', key: 'nav.users', icon: Users, perm: 'manage_users' }, { to: '/rules', key: 'nav.rules', icon: Settings2 }] }
];

export function Brand({ compact = false }: { compact?: boolean }) {
  const { t } = useApp();
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-navy-800 text-white shadow-sm ring-2 ring-teal-500/40"><Activity size={19} /></div>
      <div className="min-w-0 leading-tight">
        <div className="truncate text-[15px] font-bold text-navy-800 dark:text-white">EpiWatch PKD</div>
        {!compact && <div className="truncate text-[11px] muted">PKD Segamat | {t('app.unit')}</div>}
      </div>
    </div>
  );
}

function LiveClock() {
  const { lang } = useApp();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const h = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => window.clearInterval(h);
  }, []);
  const d = klDate(now);
  const w = epiWeek(d);
  return (
    <div className="text-xs leading-tight">
      <div className="font-semibold text-slate-700 dark:text-slate-200">{dayName(d, lang)}, {fmtDateLong(d, lang)} · <span className="tabular">{klTime(now)}</span></div>
      <div className="muted">ME {w.week}/{w.year} · {lang === 'en' ? 'Epi year' : 'Tahun epid'} {w.year}</div>
    </div>
  );
}

function SyncBar() {
  const { t, sync, syncing, runSync, can, mode, lang } = useApp();
  const nav = useNavigate();
  const last = sync?.last_success ? Date.parse(sync.last_success.started_at) : null;
  const age = last ? (Date.now() - last) / HOUR : null;
  const fresh = sync?.stale ? 'red' : age == null ? 'grey' : age <= 6 ? 'green' : age <= 9 ? 'amber' : 'red';
  const dot = { green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-red-500', grey: 'bg-slate-400' }[fresh];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 px-3 py-1.5 text-[11px] dark:border-slate-800 sm:px-5">
      <span className="inline-flex items-center gap-1.5" title={t('hdr.freshness')}>
        <span className={cn('h-2 w-2 rounded-full', dot)} />
        <span className="muted">{mode === 'local' ? (lang === 'en' ? 'Data loaded' : 'Data dimuat naik') : t('hdr.last_sync')}:</span>
        <b className="tabular">{last ? `${klDateTime(last)} (${klHourLabel(last)})` : '—'}</b>
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="muted">{mode === 'local' ? (lang === 'en' ? 'Next reminder' : 'Peringatan seterusnya') : t('hdr.next_sync')}:</span>
        <b className="tabular">{sync ? klHourLabel(sync.next_scheduled) : '—'}</b>
      </span>
      {mode === 'local' && can('import_data') && (
        <button onClick={() => nav('/sync?tab=import')} className="ml-auto inline-flex items-center gap-1 rounded-md bg-teal-700 px-2.5 py-1 font-semibold text-white hover:bg-teal-800">
          <Upload size={12} /> {lang === 'en' ? 'Load latest export' : 'Muat naik data terkini'}
        </button>
      )}
      {mode !== 'local' && can('trigger_sync') && (
        <button onClick={runSync} disabled={syncing} className="ml-auto inline-flex items-center gap-1 rounded-md bg-teal-700 px-2.5 py-1 font-semibold text-white hover:bg-teal-800 disabled:opacity-60">
          <RefreshCw size={12} className={syncing ? 'animate-spin' : ''} /> {syncing ? t('hdr.syncing') : t('hdr.refresh')}
        </button>
      )}
    </div>
  );
}

export function Layout() {
  const { t, user, sync, can, lang, setLang, theme, setTheme, provider, setUser, activeAlerts, toast, mode } = useApp();
  const [drawer, setDrawer] = useState(false);
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const loc = useLocation();
  useEffect(() => setDrawer(false), [loc.pathname, loc.search]);

  const logout = async () => {
    await provider.logout();
    setUser(null);
  };
  const search = (e: FormEvent) => {
    e.preventDefault();
    if (q.trim()) nav(`/cases?search=${encodeURIComponent(q.trim())}`);
  };
  const links = () =>
    NAV.map((g) => {
      const items = g.items.filter((i) => !i.perm || can(i.perm));
      if (!items.length) return null;
      return (
        <div key={g.group} className="mb-3">
          <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{t(g.group)}</div>
          {items.map((i) => (
            <NavLink key={i.to} to={i.to} end className={({ isActive }) => cn('flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px]', isActive ? 'bg-teal-700/10 font-semibold text-teal-800 dark:bg-teal-500/10 dark:text-teal-300' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800')}>
              <i.icon size={16} className="shrink-0" />
              <span className="truncate">{t(i.key)}</span>
              {i.to === '/ews' && activeAlerts > 0 && <span className="ml-auto rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">{activeAlerts}</span>}
            </NavLink>
          ))}
        </div>
      );
    });

  const bottomAll: NavItem[] = [
    { to: '/', key: 'navshort.dashboard', icon: LayoutDashboard },
    { to: '/cases', key: 'navshort.cases', icon: ListChecks, perm: 'view_cases' },
    { to: '/ews', key: 'navshort.ews', icon: Siren, perm: 'view_ews' },
    { to: '/gis', key: 'navshort.gis', icon: MapIcon, perm: 'view_analytics' },
    { to: '/reports/daily', key: 'navshort.reports', icon: FileText, perm: 'view_reports' },
    { to: '/sync', key: 'nav.sync', icon: RefreshCw },
    { to: '/users', key: 'nav.users', icon: Users, perm: 'manage_users' }
  ];
  const bottom = bottomAll.filter((i) => !i.perm || can(i.perm)).slice(0, 5);

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:flex">
        <div className="border-b border-slate-100 px-4 py-4 dark:border-slate-800"><Brand /></div>
        <nav className="flex-1 overflow-y-auto px-2 py-3">{links()}</nav>
        <div className="border-t border-slate-100 p-3 text-[11px] italic muted dark:border-slate-800">{t('app.tagline')}</div>
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden" onClick={() => setDrawer(false)}>
          <div className="safe-top h-full w-72 max-w-[85%] overflow-y-auto bg-white px-2 pb-8 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-2 py-4"><Brand /><button onClick={() => setDrawer(false)} className="rounded p-1"><X size={18} /></button></div>
            {links()}
          </div>
        </div>
      )}

      <header className="safe-top sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 no-print">
        <div className="flex items-center gap-2 px-3 py-2 sm:px-5">
          <button className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden" onClick={() => setDrawer(true)} aria-label="Menu"><Menu size={20} /></button>
          <div className="lg:hidden"><Brand compact /></div>
          <div className="hidden md:block"><LiveClock /></div>
          <form onSubmit={search} className="ml-auto hidden max-w-sm flex-1 md:block">
            <label className="relative block">
              <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('hdr.search')} className="input h-8 pl-8 text-xs" disabled={!can('view_cases')} />
            </label>
          </form>
          <div className="ml-auto flex items-center gap-1 md:ml-2">
            {mode === 'demo' && <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">{t('demo.badge')}</span>}
            {mode === 'local' && <span className="rounded bg-teal-700 px-1.5 py-0.5 text-[10px] font-bold text-white" title={LOCAL_BANNER[lang === 'en' ? 1 : 0]}>{lang === 'en' ? 'REAL DATA' : 'DATA SEBENAR'}</span>}
            {can('view_ews') && (
              <button onClick={() => nav('/ews')} className="relative rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800" title={t('hdr.alerts')}>
                <Bell size={18} />
                {activeAlerts > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-red-600 px-1 text-[9px] font-bold text-white">{activeAlerts}</span>}
              </button>
            )}
            <button onClick={() => setLang(lang === 'ms' ? 'en' : 'ms')} className="rounded-lg px-1.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800" title={t('hdr.language')}>{lang === 'ms' ? 'EN' : 'BM'}</button>
            <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800" title={t('hdr.theme')}>{theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button>
            <div className="hidden text-right leading-tight xl:block">
              <div className="text-xs font-semibold">{user?.full_name}</div>
              <div className="text-[10px] muted">{user ? ROLE_LABEL[user.role][lang === 'en' ? 1 : 0] : ''}</div>
            </div>
            <button onClick={logout} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800" title={t('hdr.logout')}><LogOut size={17} /></button>
          </div>
        </div>
        <SyncBar />
      </header>

      <div className="no-print">
        {mode === 'local' && <div className="border-b border-teal-200 bg-teal-50 px-3 py-1.5 text-[11px] text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200 sm:px-5">{LOCAL_BANNER[lang === 'en' ? 1 : 0]}</div>}
        {mode === 'demo' && <div className="border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200 sm:px-5">{t('demo.banner')}</div>}
        {sync?.stale && mode === 'local' && <button onClick={() => nav('/sync?tab=import')} className="block w-full border-b border-amber-300 bg-amber-50 px-3 py-2 text-left text-xs font-semibold text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200 sm:px-5">⟳ {sync.stale_reason} <u>{lang === 'en' ? 'Load file' : 'Muat naik fail'}</u></button>}
        {sync?.stale && mode !== 'local' && <div className="border-b border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200 sm:px-5">{t('stale.banner')} {sync.stale_reason ? `(${sync.stale_reason})` : ''}</div>}
      </div>

      <main className="mx-auto max-w-7xl px-3 pb-24 pt-4 sm:px-5 lg:pb-10">
        <Outlet />
      </main>

      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-20 grid border-t border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 lg:hidden no-print" style={{ gridTemplateColumns: `repeat(${bottom.length}, minmax(0, 1fr))` }}>
        {bottom.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.to === '/'} className={({ isActive }) => cn('flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium', isActive ? 'text-teal-700 dark:text-teal-300' : 'text-slate-500')}>
            <span className="relative"><i.icon size={19} />{i.to === '/ews' && activeAlerts > 0 && <span className="absolute -right-2 -top-1 rounded-full bg-red-600 px-1 text-[9px] font-bold text-white">{activeAlerts}</span>}</span>
            <span className="truncate">{t(i.key)}</span>
          </NavLink>
        ))}
      </nav>

      <AlertPopup />
      {toast && <div className="fixed bottom-20 left-1/2 z-[60] max-w-[90vw] -translate-x-1/2 rounded-lg bg-navy-900 px-4 py-2 text-sm text-white shadow-lg lg:bottom-6">{toast}</div>}
    </div>
  );
}
