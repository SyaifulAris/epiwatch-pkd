import { useState } from 'react';
import type { PeriodKey } from '../lib/types';
import { useApp, useData } from '../state/app';
import { Card, ErrorBox, Loading, Select } from '../components/ui';
import { LineMulti } from '../components/charts';
import { TimelinessTable } from './Analytics';
import { cn } from '../lib/utils';

export default function Facilities() {
  const { provider, t, lang } = useApp();
  const en = lang === 'en';
  const [period, setPeriod] = useState<PeriodKey>('30d');
  const { data, loading, error } = useData(() => provider.facilityPerformance({ period, dateField: 'notification' }), [period]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-navy-800 dark:text-white">{t('nav.facilities')}</h1>
          <p className="text-xs muted">{en ? 'Notification timeliness and completeness by notifying facility.' : 'Ketepatan masa dan kelengkapan notifikasi mengikut fasiliti.'}</p>
        </div>
        <Select className="w-48" value={period} onChange={(e) => setPeriod(e.target.value as PeriodKey)} options={(['7d', '30d', 'this_month', 'ytd'] as PeriodKey[]).map((p) => ({ value: p, label: t(`period.${p}`) }))} />
      </div>
      {error && <ErrorBox error={error} />}
      {loading && !data && <Loading />}
      {data && (
        <>
          <Card bodyClass="p-0">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100 text-sm dark:divide-slate-800">
                <thead className="bg-slate-50 dark:bg-slate-900/60">
                  <tr>
                    <th className="th">{t('c.facility')}</th><th className="th">{en ? 'Notifications' : 'Notifikasi'}</th><th className="th">{en ? 'Assessable' : 'Boleh dinilai'}</th>
                    <th className="th">% {en ? 'on time' : 'tepat masa'}</th><th className="th">{en ? 'Late' : 'Lewat'}</th><th className="th">{en ? 'Median diag→notif (d)' : 'Median diag→notif (hari)'}</th>
                    <th className="th">{en ? 'Median notif→receipt (h)' : 'Median notif→terima (jam)'}</th><th className="th">{en ? 'Incomplete' : 'Tidak lengkap'}</th><th className="th">{en ? 'Duplicates' : 'Berganda'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.rows.map((r) => (
                    <tr key={r.facility}>
                      <td className="td"><div className="font-medium">{r.facility}</div><div className="text-[11px] muted">{r.facility_type}</div></td>
                      <td className="td tabular">{r.notifications}</td><td className="td tabular">{r.assessable}</td>
                      <td className={cn('td tabular font-semibold', r.pct_on_time == null ? '' : r.pct_on_time >= 90 ? 'text-emerald-600' : r.pct_on_time >= 75 ? 'text-amber-600' : 'text-red-600')}>{r.pct_on_time ?? '—'}</td>
                      <td className="td tabular">{r.late}</td><td className="td tabular">{r.median_diag_to_notif_d ?? '—'}</td><td className="td tabular">{r.median_notif_to_receipt_h ?? '—'}</td>
                      <td className="td tabular">{r.incomplete}</td><td className="td tabular">{r.duplicates}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <div className="grid gap-3 lg:grid-cols-2">
            <Card title={en ? 'Trend in timeliness and completeness (8 epi weeks)' : 'Trend ketepatan masa dan kelengkapan (8 ME)'}>
              <LineMulti data={data.trend} x="label" unit="%" lines={[{ key: 'pct_on_time', label: en ? '% notified on time' : '% notifikasi tepat masa', color: '#0f766e' }, { key: 'pct_complete', label: en ? '% complete records' : '% rekod lengkap', color: '#2563eb', dashed: true }]} />
            </Card>
            <Card title={en ? 'Delay components' : 'Komponen kelewatan'}><TimelinessTable tl={data.timeliness} /></Card>
          </div>
          <Card title={en ? 'Indicator definitions' : 'Definisi penunjuk'}><ul className="list-disc space-y-1 pl-5 text-xs muted">{data.definitions.map((d) => <li key={d}>{d}</li>)}</ul></Card>
        </>
      )}
    </div>
  );
}
