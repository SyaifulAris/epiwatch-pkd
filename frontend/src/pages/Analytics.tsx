import { useState } from 'react';
import type { AnalyticsQuery, DateField, PeriodKey } from '../lib/types';
import { useApp, useData } from '../state/app';
import { Card, ErrorBox, Input, Loading, Notice, Select, Stat } from '../components/ui';
import { BarSimple, GroupedBars, StackedBars, TrendChart } from '../components/charts';
import { fmtDate } from '../lib/time';
import { fmtNum } from '../lib/utils';

const PERIODS: PeriodKey[] = ['today', 'yesterday', '7d', '14d', '30d', 'this_week', 'prev_week', 'this_month', 'ytd', 'custom'];
const DFS: DateField[] = ['notification', 'onset', 'diagnosis', 'receipt', 'registration'];

export function TimelinessTable({ tl }: { tl: import('../lib/types').TimelinessSummary }) {
  const { lang } = useApp();
  const en = lang === 'en';
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead><tr><th className="th">{en ? 'Interval' : 'Selang'}</th><th className="th">Median</th><th className="th">P75</th><th className="th">n</th><th className="th">{en ? 'Missing timestamps' : 'Cap masa tiada'}</th></tr></thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {tl.delays.map((d) => (
              <tr key={d.key}><td className="td">{d.label}</td><td className="td tabular font-semibold">{d.median ?? '—'} {d.median != null ? (d.unit === 'h' ? (en ? 'h' : 'jam') : (en ? 'd' : 'hari')) : ''}</td><td className="td tabular">{d.p75 ?? '—'}</td><td className="td tabular">{d.n}</td><td className="td tabular">{d.missing}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={en ? 'Notified on time' : 'Notifikasi tepat masa'} value={tl.notification_on_time.pct_on_time != null ? `${tl.notification_on_time.pct_on_time}%` : '—'} sub={`${tl.notification_on_time.on_time}/${tl.notification_on_time.on_time + tl.notification_on_time.late}`} tone="green" />
        <Stat label={en ? 'Late notifications' : 'Notifikasi lewat'} value={tl.notification_on_time.late} tone="amber" sub={`${tl.notification_on_time.not_assessable} ${en ? 'not assessable' : 'tidak boleh dinilai'}`} />
        <Stat label={en ? 'Response on time' : 'Respons tepat masa'} value={tl.response_on_time.pct_on_time != null ? `${tl.response_on_time.pct_on_time}%` : '—'} sub={`${tl.response_on_time.on_time}/${tl.response_on_time.on_time + tl.response_on_time.late}`} tone="green" />
        <Stat label={en ? 'Response late / overdue' : 'Respons lewat / tertunggak'} value={tl.response_on_time.late} tone="red" sub={`${tl.response_on_time.pending_within} ${en ? 'pending, within deadline' : 'belum, dalam tempoh'}`} />
      </div>
      <ul className="list-disc space-y-1 pl-5 text-[11px] muted">{tl.definitions.map((d) => <li key={d}>{d}</li>)}</ul>
    </div>
  );
}

export default function Analytics() {
  const { provider, t, lang } = useApp();
  const en = lang === 'en';
  const [q, setQ] = useState<AnalyticsQuery>({ period: '30d', dateField: 'notification' });
  const { data, loading, error } = useData(() => provider.analytics(q), [JSON.stringify(q)]);
  const rules = useData(() => provider.listRules(), []);
  const look = useData(() => provider.lookups(), []);
  const set = (p: Partial<AnalyticsQuery>) => setQ({ ...q, ...p });
  const lbl = (xs: { label: string; count: number }[]) => xs.map((x) => ({ label: x.label, count: x.count }));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold text-navy-800 dark:text-white">{t('nav.analytics')}</h1>
        <p className="text-xs muted">{en ? 'Time, place and person analysis with selectable date definitions.' : 'Analisis masa, tempat dan individu dengan definisi tarikh boleh dipilih.'}</p>
      </div>
      <Card bodyClass="p-3">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          <Select label={t('c.period')} value={q.period} onChange={(e) => set({ period: e.target.value as PeriodKey })} options={PERIODS.map((p) => ({ value: p, label: t(`period.${p}`) }))} />
          <Select label={t('c.date_field')} value={q.dateField} onChange={(e) => set({ dateField: e.target.value as DateField })} options={DFS.map((p) => ({ value: p, label: t(`df.${p}`) }))} />
          <Select label={t('c.disease')} value={q.disease ?? ''} onChange={(e) => set({ disease: e.target.value || undefined })} options={[{ value: '', label: t('c.all') }, ...(rules.data ?? []).map((r) => ({ value: r.code, label: r.name_ms }))]} />
          <Select label={t('c.mukim')} value={q.mukim ?? ''} onChange={(e) => set({ mukim: e.target.value || undefined })} options={[{ value: '', label: t('c.all') }, ...(look.data?.mukims ?? []).map((m) => ({ value: m, label: m }))]} />
          {q.period === 'custom' && (
            <div className="col-span-2 grid grid-cols-2 gap-2 md:col-span-1">
              <Input type="date" label={t('c.from')} value={q.from ?? ''} onChange={(e) => set({ from: e.target.value })} />
              <Input type="date" label={t('c.to')} value={q.to ?? ''} onChange={(e) => set({ to: e.target.value })} />
            </div>
          )}
        </div>
      </Card>
      {error && <ErrorBox error={error} />}
      {loading && !data && <Loading />}
      {data && (
        <>
          <Notice tone={q.dateField === 'onset' ? 'blue' : 'amber'}>{data.baseline.note}</Notice>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Stat label={`${t('c.total')} (${fmtDate(data.range.from)} – ${fmtDate(data.range.to)})`} value={fmtNum(data.total)} />
            <Stat label={en ? 'Previous equal period' : 'Tempoh setara sebelumnya'} value={fmtNum(data.previous_total)} tone="grey" />
            <Stat label={en ? 'Change' : 'Perubahan'} value={data.pct_change != null ? `${data.pct_change > 0 ? '+' : ''}${data.pct_change}%` : '—'} tone={data.pct_change != null && data.pct_change > 0 ? 'red' : 'green'} sub={data.pct_change_note ?? undefined} />
            <Stat label={en ? 'Records without this date' : 'Rekod tanpa tarikh ini'} value={fmtNum(data.undated)} tone="grey" sub={en ? 'excluded from the time analysis' : 'dikecualikan daripada analisis masa'} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title={en ? 'Daily counts, 7-day rolling average and historical baseline' : 'Kiraan harian, purata bergerak 7 hari dan baseline sejarah'} subtitle={data.baseline.method}>
              <TrendChart data={data.series.map((s) => ({ ...s, date: s.date.slice(8, 10) + '/' + s.date.slice(5, 7) }))} labels={{ count: en ? 'Cases' : 'Kes', rolling: en ? '7-day average' : 'Purata 7 hari', baseline: 'Baseline' }} height={260} />
            </Card>
            <Card title={`${en ? 'Epidemic curve' : 'Lengkung epidemik'} (${t(`df.${data.date_field}`)}, ${data.epicurve_bin === 'week' ? 'ME' : en ? 'daily' : 'harian'})`}>
              <StackedBars data={data.epicurve} keys={data.epicurve_keys} x="bin" height={260} />
            </Card>
            <Card title={en ? 'Last 12 epidemiological weeks vs same week last year' : '12 ME terakhir berbanding ME sama tahun lepas'}>
              <GroupedBars data={data.weekly.map((w) => ({ ...w, last_year: w.last_year ?? undefined }))} keys={[{ key: 'count', label: en ? 'This year' : 'Tahun ini', color: '#2563eb' }, { key: 'last_year', label: en ? 'Last year' : 'Tahun lepas', color: '#94a3b8' }]} x="label" />
            </Card>
            <Card title={en ? 'Top 10 notified diseases' : '10 penyakit paling banyak dinotifikasi'}><BarSimple data={lbl(data.top_diseases)} horizontal /></Card>
            <Card title={en ? 'Age group' : 'Kumpulan umur'}><BarSimple data={lbl(data.by_age)} color="#7c3aed" /></Card>
            <Card title={en ? 'Sex and case classification' : 'Jantina dan klasifikasi kes'}>
              <div className="grid gap-2 sm:grid-cols-2"><BarSimple data={lbl(data.by_sex)} height={200} color="#0891b2" /><BarSimple data={lbl(data.by_classification)} height={200} color="#d97706" /></div>
            </Card>
            <Card title="Mukim"><BarSimple data={lbl(data.by_mukim)} horizontal color="#0f766e" /></Card>
            <Card title={en ? 'Locality (top 15)' : 'Lokaliti (15 teratas)'}><BarSimple data={lbl(data.by_locality)} horizontal color="#65a30d" /></Card>
            <Card title={en ? 'Notifying facility' : 'Fasiliti pemberi notifikasi'}><BarSimple data={lbl(data.by_facility)} horizontal color="#2563eb" /></Card>
            <Card title={en ? 'Registration & investigation status' : 'Status pendaftaran & siasatan'}><BarSimple data={lbl(data.by_status)} horizontal color="#dc2626" /></Card>
          </div>
          <Card title={en ? 'Notification and public health response timeliness' : 'Ketepatan masa notifikasi dan respons kesihatan awam'}>
            <TimelinessTable tl={data.timeliness} />
          </Card>
          <Card title={en ? 'Incidence rate per 100,000' : 'Kadar insiden per 100,000'}>
            {data.incidence.available ? (
              <table className="min-w-full text-sm"><tbody>{data.incidence.rows.map((r) => <tr key={r.key}><td className="td">{r.key}</td><td className="td tabular">{r.cases}</td><td className="td tabular">{fmtNum(r.population)}</td><td className="td tabular font-semibold">{r.rate}</td></tr>)}</tbody></table>
            ) : <Notice tone="grey">{data.incidence.note}</Notice>}
            <p className="mt-2 text-[11px] muted">{en ? 'Attack rates are only calculated in Outbreak Management when an exposed-population denominator is entered.' : 'Kadar serangan hanya dikira dalam Pengurusan Wabak apabila denominator populasi terdedah dimasukkan.'}</p>
          </Card>
        </>
      )}
    </div>
  );
}
