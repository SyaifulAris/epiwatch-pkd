import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Alert, Lang, SyncStatus, User } from '../lib/types';
import type { DataProvider } from '../data/provider';
import { DemoProvider } from '../data/demoProvider';
import { ApiProvider } from '../data/apiProvider';
import { translate } from '../lib/i18n';
import { can as canRole, type Permission } from '../lib/permissions';

/** Build-time mode: 'api' (server backend) or 'demo' (static build, e.g. GitHub Pages). */
export const DATA_MODE: 'demo' | 'api' = import.meta.env.VITE_DATA_MODE === 'api' ? 'api' : 'demo';
/** Runtime mode of a static build: synthetic demo, or real eNotifikasi export processed on this device only. */
export type RuntimeMode = 'demo' | 'local' | 'api';
const MODE_KEY = 'epiwatch-runtime-mode';
function createProvider(m: RuntimeMode): DataProvider {
  if (DATA_MODE === 'api') return new ApiProvider(import.meta.env.VITE_API_BASE || '/api');
  return new DemoProvider({ local: m === 'local' });
}
function initialMode(): RuntimeMode {
  if (DATA_MODE === 'api') return 'api';
  try {
    return localStorage.getItem(MODE_KEY) === 'local' ? 'local' : 'demo';
  } catch {
    return 'demo';
  }
}

interface AppState {
  provider: DataProvider;
  mode: RuntimeMode;
  chooseMode: (m: 'demo' | 'local') => DataProvider;
  user: User | null;
  setUser: (u: User | null) => void;
  ready: boolean;
  lang: Lang;
  setLang: (l: Lang) => void;
  theme: 'light' | 'dark';
  setTheme: (t: 'light' | 'dark') => void;
  t: (key: string, fallback?: string) => string;
  version: number;
  bump: () => void;
  sync: SyncStatus | null;
  syncing: boolean;
  runSync: () => Promise<void>;
  popup: Alert[];
  dismissPopup: () => void;
  activeAlerts: number;
  can: (p: Permission) => boolean;
  toast: string | null;
  notify: (msg: string) => void;
}

const Ctx = createContext<AppState | null>(null);
const SEEN_KEY = 'epiwatch-seen-alerts';
const readSeen = (): Set<string> => {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? '[]'));
  } catch {
    return new Set();
  }
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [provider, setProvider] = useState<DataProvider>(() => createProvider(initialMode()));
  const mode: RuntimeMode = provider.mode;
  const chooseMode = useCallback((m: 'demo' | 'local') => {
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      /* ignore */
    }
    if (provider.mode === m) return provider;
    const p = createProvider(m);
    setProvider(p);
    return p;
  }, [provider]);
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem('epiwatch-lang') as Lang) || 'ms');
  const [theme, setThemeState] = useState<'light' | 'dark'>(() => {
    const s = localStorage.getItem('epiwatch-theme');
    if (s === 'light' || s === 'dark') return s;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  const [version, setVersion] = useState(0);
  const [sync, setSync] = useState<SyncStatus | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [popup, setPopup] = useState<Alert[]>([]);
  const [activeAlerts, setActiveAlerts] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const lastSuccessId = useRef<string | null>(null);
  const lastReminder = useRef<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('epiwatch-theme', theme);
  }, [theme]);
  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem('epiwatch-lang', lang);
  }, [lang]);
  useEffect(() => {
    provider.me().then((u) => {
      setUser(u);
      setReady(true);
    });
  }, [provider]);

  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  }, []);

  const refreshStatus = useCallback(async () => {
    if (!user) return;
    try {
      const s = await provider.syncStatus();
      // Real-data mode: remind the officer when a 0800H/1300H/1700H/2330H slot passes without a newer export.
      if (provider.mode === 'local' && s.stale && s.last_success && s.stale_reason && s.stale_reason !== lastReminder.current) {
        lastReminder.current = s.stale_reason;
        setToast(s.stale_reason);
        window.setTimeout(() => setToast(null), 8000);
        try {
          if ('Notification' in window && Notification.permission === 'granted') new Notification('EpiWatch PKD', { body: s.stale_reason, icon: `${import.meta.env.BASE_URL}icons/icon-192.png` });
        } catch {
          /* notifications unsupported (e.g. iOS Safari tab) */
        }
      }
      setSync(s);
      const id = s.last_success?.id ?? null;
      if (lastSuccessId.current && id && id !== lastSuccessId.current) bump(); // a scheduled sync completed
      lastSuccessId.current = id;
    } catch {
      /* keep last status */
    }
  }, [provider, user, bump]);

  useEffect(() => {
    refreshStatus();
    const h = window.setInterval(refreshStatus, 60_000);
    return () => window.clearInterval(h);
  }, [refreshStatus, version]);

  // Outbreak alert pop-up: new, unseen alerts detected in the last 48 hours.
  useEffect(() => {
    if (!user || !canRole(user.role, 'view_ews')) return;
    provider.listAlerts().then((as) => {
      setActiveAlerts(as.filter((a) => ['new', 'acknowledged', 'under_verification'].includes(a.status)).length);
      const seen = readSeen();
      const fresh = as.filter((a) => a.status === 'new' && !seen.has(a.id) && Date.now() - Date.parse(a.detected_at) < 48 * 3600_000);
      if (fresh.length) setPopup(fresh);
    }).catch(() => undefined);
  }, [provider, user, version]);

  const dismissPopup = useCallback(() => {
    const seen = readSeen();
    popup.forEach((a) => seen.add(a.id));
    sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
    setPopup([]);
  }, [popup]);

  const t = useCallback((k: string, fb?: string) => translate(lang, k, fb), [lang]);

  const runSync = useCallback(async () => {
    setSyncing(true);
    try {
      const r = await provider.runSync();
      if (r.run.status === 'success') notify(lang === 'en' ? `Sync complete: ${r.run.new_records} new, ${r.run.updated_records} updated` : `Sync selesai: ${r.run.new_records} baharu, ${r.run.updated_records} dikemas kini`);
      else notify(r.run.error ?? 'Sync gagal');
      bump();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setSyncing(false);
    }
  }, [provider, bump, notify, lang]);

  const value: AppState = {
    provider, mode, chooseMode, user, setUser, ready, lang, setLang: setLangState, theme, setTheme: setThemeState, t, version, bump,
    sync, syncing, runSync, popup, dismissPopup, activeAlerts, can: (p) => canRole(user?.role, p), toast, notify
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const c = useContext(Ctx);
  if (!c) throw new Error('useApp outside AppProvider');
  return c;
}

export function useData<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | undefined; error: string | null; loading: boolean } {
  const { version } = useApp();
  const [st, setSt] = useState<{ data: T | undefined; error: string | null; loading: boolean }>({ data: undefined, error: null, loading: true });
  useEffect(() => {
    let live = true;
    setSt((s) => ({ ...s, loading: true }));
    const h = window.setTimeout(() => {
      fn()
        .then((d) => live && setSt({ data: d, error: null, loading: false }))
        .catch((e) => live && setSt({ data: undefined, error: String((e as Error).message ?? e), loading: false }));
    }, 0);
    return () => {
      live = false;
      window.clearTimeout(h);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);
  return st;
}
