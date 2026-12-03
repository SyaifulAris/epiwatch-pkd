import type { Alert, CaseFilter, CaseView, DashboardSummary, Kpi, KpiColor, Scope } from '../lib/types';
import { addDays, klDate } from '../lib/time';
import { applyFilter } from './filter';
import { dataQuality } from './analytics';
import { mean } from '../lib/utils';

export const ACTIVE_ALERT = new Set(['new', 'acknowledged', 'under_verification']);
const SEV: Record<string, number> = { critical: 0, high: 1, moderate: 2, information: 3 };
export const sortAlerts = (a: Alert[]) => [...a].sort((x, y) => SEV[x.severity] - SEV[y.severity] || y.updated_at.localeCompare(x.updated_at));

export function buildDashboard(
  cases: CaseView[],
  alerts: Alert[],
  nameOf: (code: string) => string,
  ctx: { now: number; today: string; scope: Scope }
): DashboardSummary {
  const count = (f: CaseFilter) => applyFilter(cases, f, ctx.today).length;
  const sp = ctx.scope;
  const k = (key: string, color: KpiColor, filter: CaseFilter, scope = ''): Kpi => ({ key, color, filter, link: null, scope, value: count(filter) });
  const kpis: Kpi[] = [
    k('today', 'blue', { period: 'today' }),
    k('new_since_sync', 'blue', { newSinceSync: true }),
    k('yesterday', 'navy', { period: 'yesterday' }),
    k('this_week', 'navy', { period: 'this_week' }),
    k('this_month', 'navy', { period: 'this_month' }),
    k('ytd', 'navy', { period: 'ytd' }),
    k('pending_registration', 'amber', { period: sp, status: 'pending_registration', sort: 'longest' }, sp),
    k('pending_investigation', 'amber', { period: sp, status: 'pending_investigation', sort: 'longest' }, sp),
    k('no_action', 'red', { period: sp, status: 'no_action', sort: 'longest' }, sp),
    k('overdue', 'red', { period: sp, status: 'overdue', sort: 'longest' }, sp),
    k('late', 'amber', { period: sp, status: 'late' }, sp),
    { key: 'active_alerts', color: 'red', value: alerts.filter((a) => ACTIVE_ALERT.has(a.status)).length, filter: null, link: '/ews', scope: '' },
    { key: 'confirmed_outbreaks', color: 'purple', value: alerts.filter((a) => a.status === 'confirmed').length, filter: null, link: '/outbreaks', scope: '' },
    k('incomplete', 'grey', { period: sp, status: 'incomplete' }, sp),
    k('pending_geocode', 'grey', { period: sp, status: 'pending_geocode' }, sp),
    k('completed', 'green', { period: sp, status: 'completed' }, sp)
  ];

  const todays = applyFilter(cases, { period: 'today' }, ctx.today);
  const byD = new Map<string, number>();
  todays.forEach((c) => byD.set(c.disease, (byD.get(c.disease) ?? 0) + 1));
  const sorted = [...byD.entries()].sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 6).map(([key, count]) => ({ key, name: nameOf(key), count }));
  const rest = sorted.slice(6).reduce((s, [, c]) => s + c, 0);
  if (rest) top.push({ key: 'OTHERS', name: 'Lain-lain', count: rest });

  // 7-day trend by notification date; baseline = mean daily count of the 28 days before the window.
  const daily = new Map<string, number>();
  cases.forEach((c) => {
    if (!c.notified_at) return;
    const d = klDate(c.notified_at);
    daily.set(d, (daily.get(d) ?? 0) + 1);
  });
  const base: number[] = [];
  for (let i = 7; i < 35; i++) base.push(daily.get(addDays(ctx.today, -i)) ?? 0);
  const baseline = Math.round(mean(base) * 10) / 10;
  const trend = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(ctx.today, -i);
    trend.push({ date: d, count: daily.get(d) ?? 0, baseline });
  }

  const scoped = applyFilter(cases, { period: sp === 'today' ? '7d' : sp }, ctx.today);
  return {
    generated_at: new Date(ctx.now).toISOString(),
    today: ctx.today,
    scope: sp,
    kpis,
    today_by_disease: top,
    trend,
    baseline_note: 'Baseline = purata notifikasi harian 28 hari sebelum tetingkap 7 hari (hari ini adalah separa hari).',
    active_alerts: sortAlerts(alerts.filter((a) => ACTIVE_ALERT.has(a.status) || a.status === 'confirmed')).slice(0, 6),
    data_quality_score: dataQuality(scoped).score
  };
}
