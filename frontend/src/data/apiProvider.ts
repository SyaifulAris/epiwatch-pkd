// Connects the UI to the EpiWatch FastAPI backend (session cookie + double-submit CSRF token).
import type { DataProvider, LoginInput } from './provider';
import type { AnalyticsQuery, CaseFilter, DiseaseRule, ImportPreview, User, WorkflowPatch } from '../lib/types';
import { filterToParams } from '../engine/filter';

function csrf(): string {
  const m = document.cookie.match(/(?:^|; )epiwatch_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}

export class ApiProvider implements DataProvider {
  mode = 'api' as const;
  constructor(private base: string) {}

  private async req<T>(path: string, init: RequestInit = {}): Promise<T> {
    const method = (init.method ?? 'GET').toUpperCase();
    const headers: Record<string, string> = { Accept: 'application/json', ...(init.headers as Record<string, string>) };
    if (method !== 'GET') headers['X-CSRF-Token'] = csrf();
    if (init.body && !(init.body instanceof FormData)) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${this.base}${path}`, { ...init, method, headers, credentials: 'include', cache: 'no-store' });
    if (res.status === 401) throw new Error('Sesi tamat. Sila log masuk semula.');
    if (!res.ok) {
      let msg = `${res.status} ${res.statusText}`;
      try { const j = await res.json(); msg = j.detail ?? msg; } catch { /* ignore */ }
      throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    }
    const ct = res.headers.get('content-type') ?? '';
    return (ct.includes('application/json') ? res.json() : res.blob()) as Promise<T>;
  }
  private post<T>(path: string, body?: unknown) {
    return this.req<T>(path, { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body ?? {}) });
  }

  login(i: LoginInput) { return this.post<User>('/auth/login', { username: i.username, password: i.password, otp: i.otp }); }
  async logout() { await this.post('/auth/logout'); }
  async me() { try { return await this.req<User>('/auth/me'); } catch { return null; } }
  syncStatus() { return this.req<any>('/sync/status'); }
  dashboard(scope: string) { return this.req<any>(`/dashboard?scope=${scope}`); }
  listCases(f: CaseFilter) { return this.req<any>(`/cases?${filterToParams(f)}&page=${f.page ?? 1}&page_size=${f.pageSize ?? 25}`); }
  async getCase(id: string) { return this.req<any>(`/cases/${encodeURIComponent(id)}`); }
  updateWorkflow(id: string, p: WorkflowPatch) { return this.req<any>(`/cases/${encodeURIComponent(id)}/workflow`, { method: 'PATCH', body: JSON.stringify(p) }); }
  exportCases(f: CaseFilter, format: 'xlsx' | 'csv') { return this.req<Blob>(`/export/cases.${format}?${filterToParams(f)}`); }
  analytics(q: AnalyticsQuery) { return this.post<any>('/analytics', q); }
  facilityPerformance(q: AnalyticsQuery) { return this.post<any>('/analytics/facilities', q); }
  dataQuality() { return this.req<any>('/data-quality'); }
  geo(q: { period: string; from?: string; to?: string; disease?: string }) { return this.req<any>(`/gis/cases?${new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][])}`); }
  listAlerts() { return this.req<any>('/alerts'); }
  transitionAlert(id: string, input: object) { return this.post<any>(`/alerts/${encodeURIComponent(id)}/transition`, input); }
  rerunEws() { return this.post<any>('/alerts/evaluate'); }
  listRules() { return this.req<any>('/rules'); }
  saveRule(r: DiseaseRule) { return this.req<any>(`/rules/${r.code}`, { method: 'PUT', body: JSON.stringify(r) }); }
  approveRule(code: string, activate: boolean) { return this.post<any>(`/rules/${code}/approve`, { activate }); }
  runSync() { return this.post<any>('/sync/run'); }
  syncRuns() { return this.req<any>('/sync/runs'); }
  dailyReport(date?: string, at?: number) { return this.req<any>(`/reports/daily?${new URLSearchParams({ ...(date ? { date } : {}), ...(at ? { at: String(at) } : {}) })}`); }
  weeklyReport(year: number, week: number) { return this.req<any>(`/reports/weekly?year=${year}&week=${week}`); }
  reportArchive() { return this.req<any>('/reports/archive'); }
  importPreview(file: File, mapping?: Record<string, string | null>) {
    const fd = new FormData();
    fd.append('file', file);
    if (mapping) fd.append('mapping', JSON.stringify(mapping));
    return this.post<any>('/import/preview', fd);
  }
  importCommit(p: ImportPreview) { return this.post<any>('/import/commit', { token: (p as ImportPreview & { token?: string }).token }); }
  listUsers() { return this.req<any>('/users'); }
  saveUser(u: Partial<User> & { password?: string }) { return u.id ? this.req<any>(`/users/${u.id}`, { method: 'PUT', body: JSON.stringify(u) }) : this.post<any>('/users', u); }
  auditLog() { return this.req<any>('/audit'); }
  officers() { return this.req<any>('/lookups/officers'); }
  lookups() { return this.req<any>('/lookups'); }
}
