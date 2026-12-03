import { useState } from 'react';
import { useApp, useData } from '../state/app';
import { Button, Card, Input, Loading, Notice, Stat } from '../components/ui';
import { AlertStatusBadge, SeverityBadge } from '../components/badges';
import { BarSimple } from '../components/charts';
import { AlertDetail } from './Ews';
import { fmtDate, klDate, klDateTime } from '../lib/time';
import type { Alert } from '../lib/types';
import { round } from '../lib/utils';

function OutbreakCard({ a, onOpen }: { a: Alert; onOpen: () => void }) {
  const { provider, can, lang } = useApp();
  const en = lang === 'en';
  const cases = useData(() => (can('view_cases') ? provider.listCases({ ids: a.case_ids, pageSize: 500 }) : Promise.resolve({ items: [], total: 0 })), [a.id, a.case_ids.length]);
  const [pop, setPop] = useState('');
  const n = a.case_count;
  const denom = Number(pop);
  const ar = denom > 0 && n <= denom ? (n / denom) * 100 : null;
  // Wilson 95% CI for a proportion
  const ci = (() => {
    if (!(denom > 0) || n > denom) return null;
    const p = n / denom, z = 1.96, d = 1 + (z * z) / denom;
    const c = (p + (z * z) / (2 * denom)) / d;
    const h = (z * Math.sqrt((p * (1 - p)) / denom + (z * z) / (4 * denom * denom))) / d;
    return [round((c - h) * 100, 1), round((c + h) * 100, 1)];
  })();
  const curve = new Map<string, number>();
  (cases.data?.items ?? []).forEach((c) => {
    const d = c.onset_date ?? (c.notified_at ? klDate(c.notified_at) : null);
    if (d) curve.set(d, (curve.get(d) ?? 0) + 1);
  });
  const curveData = [...curve.entries()].sort().map(([d, count]) => ({ label: fmtDate(d).slice(0, 5), count }));
  return (
    <Card title={<span className="flex flex-wrap items-center gap-2">{a.outbreak_id ?? a.code} · {a.disease_name} <SeverityBadge s={a.severity} /> <AlertStatusBadge s={a.status} /></span>} subtitle={`${a.locality ?? ''}${a.mukim ? ` · Mukim ${a.mukim}` : ''} · ${en ? 'detected' : 'dikesan'} ${klDateTime(a.detected_at)}`} actions={<Button size="sm" variant="secondary" onClick={onOpen}>{en ? 'Manage' : 'Urus'}</Button>}>
      <div className="grid gap-3 lg:grid-cols-2">
        <div>
          <div className="text-xs font-semibold muted">{en ? 'Epidemic curve of linked cases (onset date; notification date if onset missing)' : 'Lengkung epidemik kes berkaitan (tarikh onset; tarikh notifikasi jika onset tiada)'}</div>
          {cases.loading && !cases.data ? <Loading /> : curveData.length ? <BarSimple data={curveData} height={180} color="#dc2626" /> : <Notice tone="grey">{en ? 'Case-level data not available for your role.' : 'Data peringkat kes tidak tersedia untuk peranan anda.'}</Notice>}
        </div>
        <div className="space-y-2">
          <Stat label={en ? 'Linked cases' : 'Kes berkaitan'} value={n} tone="red" />
          <Input type="number" min={1} label={en ? 'Exposed population (denominator) — required for attack rate' : 'Populasi terdedah (denominator) — wajib untuk kadar serangan'} value={pop} onChange={(e) => setPop(e.target.value)} placeholder={en ? 'e.g. number of students in hostel' : 'cth. bilangan pelajar asrama'} />
          {ar != null ? (
            <Stat label={en ? 'Attack rate' : 'Kadar serangan'} value={`${round(ar, 1)}%`} tone="purple" sub={ci ? `95% CI (Wilson): ${ci[0]}–${ci[1]}%` : undefined} />
          ) : <Notice tone="grey">{en ? 'Attack rate is not calculated without a valid exposed-population denominator.' : 'Kadar serangan tidak dikira tanpa denominator populasi terdedah yang sah.'}</Notice>}
        </div>
      </div>
    </Card>
  );
}

export default function Outbreaks() {
  const { provider, t, lang } = useApp();
  const en = lang === 'en';
  const { data, loading } = useData(() => provider.listAlerts(), []);
  const [open, setOpen] = useState<Alert | null>(null);
  const confirmed = (data ?? []).filter((a) => a.status === 'confirmed');
  const resolved = (data ?? []).filter((a) => a.status === 'resolved' && a.outbreak_id);
  const verifying = (data ?? []).filter((a) => a.status === 'under_verification');
  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-lg font-bold text-navy-800 dark:text-white">{t('nav.outbreaks')}</h1>
        <p className="text-xs muted">{en ? 'Outbreaks confirmed by authorised public health personnel. EpiWatch never declares outbreaks automatically.' : 'Wabak yang disahkan oleh pegawai kesihatan awam berkuasa. EpiWatch tidak mengisytiharkan wabak secara automatik.'}</p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat label={en ? 'Confirmed active' : 'Disahkan aktif'} value={confirmed.length} tone="red" />
        <Stat label={en ? 'Under verification' : 'Dalam verifikasi'} value={verifying.length} tone="purple" />
        <Stat label={en ? 'Resolved' : 'Diselesaikan'} value={resolved.length} tone="green" />
      </div>
      {loading && !data && <Loading />}
      {confirmed.map((a) => <OutbreakCard key={a.id} a={a} onOpen={() => setOpen(a)} />)}
      {data && !confirmed.length && <div className="card py-8 text-center text-sm muted">{en ? 'No confirmed active outbreaks.' : 'Tiada wabak aktif yang disahkan.'}</div>}
      {verifying.length > 0 && (
        <Card title={en ? 'Signals under verification' : 'Isyarat dalam verifikasi'} bodyClass="p-0">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">{verifying.map((a) => <li key={a.id}><button className="w-full px-4 py-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800" onClick={() => setOpen(a)}>{a.code} — {a.disease_name} — {a.locality ?? a.mukim} ({a.case_count})</button></li>)}</ul>
        </Card>
      )}
      {resolved.length > 0 && (
        <Card title={en ? 'Resolved outbreaks' : 'Wabak diselesaikan'} bodyClass="p-0">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">{resolved.map((a) => <li key={a.id}><button className="w-full px-4 py-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800" onClick={() => setOpen(a)}>{a.outbreak_id} — {a.disease_name} — {a.locality} ({a.case_count})</button></li>)}</ul>
        </Card>
      )}
      <AlertDetail alert={open ? (data ?? []).find((x) => x.id === open.id) ?? open : null} onClose={() => setOpen(null)} />
    </div>
  );
}
