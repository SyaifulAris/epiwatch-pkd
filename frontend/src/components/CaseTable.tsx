import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, FileSpreadsheet, Search } from 'lucide-react';
import type { CaseFilter, DateField, PeriodKey, SortKey, StatusKey } from '../lib/types';
import { useApp, useData } from '../state/app';
import { filterToParams, paramsToFilter } from '../engine/filter';
import { Button, Card, ErrorBox, Input, Loading, Pager, Select, Notice } from './ui';
import { CategoryBadge, PriorityBadge } from './badges';
import { Elapsed } from './Elapsed';
import { CaseDrawer } from './CaseDrawer';
import { klDate, klDateTime } from '../lib/time';
import { downloadBlob } from '../lib/utils';

const PERIODS: PeriodKey[] = ['all', 'today', 'yesterday', '7d', '14d', '30d', 'this_week', 'prev_week', 'this_month', 'ytd', 'custom'];
const DFS: DateField[] = ['notification', 'onset', 'diagnosis', 'receipt', 'registration'];
const STATUSES: StatusKey[] = ['all', 'new', 'pending_registration', 'registered', 'pending_investigation', 'in_progress', 'no_action', 'confirmed_no_action', 'overdue', 'completed', 'closed', 'referred', 'rejected_duplicate', 'unknown', 'incomplete', 'pending_geocode', 'late', 'outbreak'];
const SORTS: SortKey[] = ['recent', 'priority', 'longest', 'disease', 'locality', 'officer'];

export function CaseTable({ preset = {}, title, subtitle, lockStatus = false }: { preset?: CaseFilter; title: string; subtitle?: string; lockStatus?: boolean }) {
  const { provider, t, can, notify } = useApp();
  const [params, setParams] = useSearchParams();
  const urlF = paramsToFilter(params);
  delete (urlF as Record<string, unknown>).page;
  const filter: CaseFilter = { ...preset, ...urlF, ...(lockStatus ? { status: preset.status } : {}) };
  const page = Number(params.get('page') ?? 1) || 1;
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState(filter.search ?? '');
  const key = JSON.stringify(filter);
  const { data, loading, error } = useData(() => provider.listCases({ ...filter, page, pageSize: 25 }), [key, page]);
  const look = useData(() => provider.lookups(), []);
  const rules = useData(() => provider.listRules(), []);

  const set = (patch: Partial<CaseFilter>) => {
    const next: Record<string, unknown> = { ...urlF, ...patch };
    Object.keys(next).forEach((k) => (next[k] === '' || next[k] === undefined || next[k] === false) && delete next[k]);
    setParams(filterToParams(next as CaseFilter));
  };
  const exp = async (fmt: 'xlsx' | 'csv') => {
    try {
      const blob = await provider.exportCases(filter, fmt);
      downloadBlob(blob, `epiwatch-senarai-kes-${klDate(Date.now())}.${fmt}`);
    } catch (e) {
      notify((e as Error).message);
    }
  };
  const opt = (arr: string[], prefix: string) => arr.map((v) => ({ value: v, label: t(`${prefix}.${v}`) }));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-navy-800 dark:text-white">{title}</h1>
          {subtitle && <p className="text-xs muted">{subtitle}</p>}
        </div>
        {can('export_line_list') && (
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => exp('xlsx')}><FileSpreadsheet size={14} /> {t('c.export_xlsx')}</Button>
            <Button variant="secondary" size="sm" onClick={() => exp('csv')}><Download size={14} /> {t('c.export_csv')}</Button>
          </div>
        )}
      </div>

      <Card bodyClass="p-3">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
          <Select label={t('c.period')} value={filter.period ?? 'all'} onChange={(e) => set({ period: e.target.value as PeriodKey })} options={opt(PERIODS, 'period')} />
          <Select label={t('c.date_field')} value={filter.dateField ?? 'notification'} onChange={(e) => set({ dateField: e.target.value as DateField })} options={opt(DFS, 'df')} />
          <Select label={t('c.disease')} value={filter.disease ?? ''} onChange={(e) => set({ disease: e.target.value })} options={[{ value: '', label: t('c.all') }, ...(rules.data ?? []).map((r) => ({ value: r.code, label: r.name_ms }))]} />
          <Select label={t('c.mukim')} value={filter.mukim ?? ''} onChange={(e) => set({ mukim: e.target.value })} options={[{ value: '', label: t('c.all') }, ...(look.data?.mukims ?? []).map((m) => ({ value: m, label: m }))]} />
          <Select label={t('c.status')} value={filter.status ?? 'all'} disabled={lockStatus} onChange={(e) => set({ status: e.target.value as StatusKey })} options={opt(STATUSES, 'status')} />
          <Select label={t('c.sort')} value={filter.sort ?? 'recent'} onChange={(e) => set({ sort: e.target.value as SortKey })} options={opt(SORTS, 'sort')} />
          <form className="col-span-2 md:col-span-1" onSubmit={(e) => { e.preventDefault(); set({ search: q }); }}>
            <span className="label">{t('c.search')}</span>
            <div className="flex gap-1">
              <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="SGT-…" />
              <Button type="submit" variant="secondary" className="h-[38px] px-2" aria-label="search"><Search size={14} /></Button>
            </div>
          </form>
        </div>
        {filter.period === 'custom' && (
          <div className="mt-2 grid grid-cols-2 gap-2 sm:w-96">
            <Input type="date" label={t('c.from')} value={filter.from ?? ''} onChange={(e) => set({ from: e.target.value })} />
            <Input type="date" label={t('c.to')} value={filter.to ?? ''} onChange={(e) => set({ to: e.target.value })} />
          </div>
        )}
        {(filter.newSinceSync || filter.ids) && <Notice className="mt-2">{filter.newSinceSync ? t('kpi.new_since_sync') : `${filter.ids?.length} ${t('c.cases')}`} — <button className="underline" onClick={() => setParams('')}>{t('c.reset')}</button></Notice>}
      </Card>

      <Card bodyClass="p-0">
        {error && <div className="p-3"><ErrorBox error={error} /></div>}
        {loading && !data && <Loading text={t('c.loading')} />}
        {data && (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full divide-y divide-slate-100 dark:divide-slate-800">
                <thead className="bg-slate-50 dark:bg-slate-900/60">
                  <tr>
                    <th className="th">{t('c.case_id')}</th><th className="th">{t('c.disease')}</th><th className="th">{t('c.notified')}</th><th className="th">{t('c.status')}</th>
                    <th className="th">{t('c.elapsed')}</th><th className="th">{t('c.deadline')}</th><th className="th">{t('c.officer')}</th><th className="th">{t('c.locality')}</th><th className="th">{t('c.priority')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.items.map((c) => (
                    <tr key={c.id} className="cursor-pointer hover:bg-teal-50/50 dark:hover:bg-slate-800/50" onClick={() => setOpen(c.id)}>
                      <td className="td font-mono text-xs font-semibold text-teal-800 dark:text-teal-300">{c.case_ref}</td>
                      <td className="td">{c.disease_name}<div className="text-[11px] muted">{t(`class.${c.case_classification}`)}</div></td>
                      <td className="td whitespace-nowrap text-xs">{klDateTime(c.notified_at)}</td>
                      <td className="td"><CategoryBadge c={c} /></td>
                      <td className="td text-xs"><Elapsed from={c.received_at} stop={c.first_action_at} /></td>
                      <td className="td whitespace-nowrap text-xs">{c.action_deadline ? <span className={c.overdue ? 'font-semibold text-red-600' : ''}>{klDateTime(c.action_deadline)}</span> : <span className="muted">{t('c.no_deadline')}</span>}</td>
                      <td className="td text-xs">{c.assigned_officer ?? <span className="muted">—</span>}</td>
                      <td className="td text-xs">{c.locality ?? t('c.unknown')}<div className="muted">{c.mukim}</div></td>
                      <td className="td"><PriorityBadge p={c.priority} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 md:hidden">
              {data.items.map((c) => (
                <button key={c.id} className="block w-full px-3 py-3 text-left active:bg-slate-50 dark:active:bg-slate-800" onClick={() => setOpen(c.id)}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold text-teal-800 dark:text-teal-300">{c.case_ref}</div>
                      <div className="text-sm font-medium">{c.disease_name}</div>
                    </div>
                    <PriorityBadge p={c.priority} />
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] muted">
                    <span>{klDateTime(c.notified_at)}</span>
                    <span>{c.locality ?? '—'}, {c.mukim ?? '—'}</span>
                    <span>⏱ <Elapsed from={c.received_at} stop={c.first_action_at} /></span>
                  </div>
                  <div className="mt-1.5"><CategoryBadge c={c} /></div>
                </button>
              ))}
            </div>
            {!data.items.length && <div className="py-10 text-center text-sm muted">{t('c.no_data')}</div>}
            <div className="px-3 pb-3">
              <Pager page={page} total={data.total} size={25} onPage={(p) => { const n = new URLSearchParams(params); n.set('page', String(p)); setParams(n); }} labels={{ prev: t('c.prev'), next: t('c.next'), of: t('c.of') }} />
            </div>
          </>
        )}
      </Card>
      <CaseDrawer id={open} onClose={() => setOpen(null)} />
    </div>
  );
}
