import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Siren } from 'lucide-react';
import type { Kpi, Scope } from '../lib/types';
import { useApp, useData } from '../state/app';
import { filterToParams } from '../engine/filter';
import { Card, ErrorBox, Loading, Segmented, TEXT_TONE, Notice, Badge } from '../components/ui';
import { AlertStatusBadge, SeverityBadge } from '../components/badges';
import { BarSimple, TrendChart } from '../components/charts';
import { fmtDate } from '../lib/time';
import { cn, fmtNum } from '../lib/utils';

const BORDER: Record<string, string> = {
  blue: 'border-l-blue-500', green: 'border-l-emerald-500', amber: 'border-l-amber-500', red: 'border-l-red-500',
  purple: 'border-l-violet-500', grey: 'border-l-slate-400', navy: 'border-l-navy-600'
};

export default function Dashboard() {
  const { provider, t, can, lang } = useApp();
  const [scope, setScopeState] = useState<Scope>(() => (localStorage.getItem('epiwatch-scope') as Scope) || '30d');
  const setScope = (s: Scope) => {
    localStorage.setItem('epiwatch-scope', s);
    setScopeState(s);
  };
  const { data, loading, error } = useData(() => provider.dashboard(scope), [scope]);
  const rules = useData(() => provider.listRules(), []);
  const short = (k: string, n: string) => rules.data?.find((r) => r.code === k)?.short ?? n;
  const nav = useNavigate();
  const en = lang === 'en';
  const go = (k: Kpi) => {
    if (k.link) nav(k.link);
    else if (k.filter && can('view_cases')) nav(`/cases?${filterToParams(k.filter)}`);
  };
  const clickable = (k: Kpi) => !!k.link || (!!k.filter && can('view_cases'));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-navy-800 dark:text-white">{t('nav.dashboard')}</h1>
          <p className="text-xs muted">{t('app.pkd')} — {t('app.full')}</p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="muted">{t('kpi.scope')}:</span>
          <Segmented value={scope} onChange={setScope} options={(['today', '7d', '30d'] as Scope[]).map((s) => ({ value: s, label: t(`kpi.scope.${s}`) }))} />
        </div>
      </div>
      {error && <ErrorBox error={error} />}
      {loading && !data && <Loading />}
      {data && (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {data.kpis.map((k) => (
              <button
                key={k.key}
                onClick={() => go(k)}
                disabled={!clickable(k)}
                className={cn('card group border-l-4 p-3 text-left transition enabled:hover:-translate-y-0.5 enabled:hover:shadow-md disabled:cursor-default', BORDER[k.color])}
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="text-[11px] font-medium leading-tight text-slate-600 dark:text-slate-300">{t(`kpi.${k.key}`)}</span>
                  {clickable(k) && <ChevronRight size={14} className="shrink-0 text-slate-300 group-hover:text-teal-600" />}
                </div>
                <div className={cn('mt-1 text-3xl font-bold tabular', TEXT_TONE[k.color === 'navy' ? 'navy' : k.color])}>{fmtNum(k.value)}</div>
                {k.scope && <div className="text-[10px] muted">{t('kpi.scope')}: {t(`kpi.scope.${k.scope}`)}</div>}
              </button>
            ))}
          </div>

          <details className="card px-4 py-2 text-xs">
            <summary className="cursor-pointer font-semibold text-teal-800 dark:text-teal-300">{t('kpi.definitions')}</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-600 dark:text-slate-300">
              <li>{en ? 'Notification counts (today, yesterday, epi week, month, year) use the notification date (Asia/Kuala_Lumpur) and include notifications later rejected or flagged as duplicates.' : 'Kiraan notifikasi (hari ini, semalam, ME, bulan, tahun) menggunakan tarikh notifikasi (waktu Malaysia) dan termasuk notifikasi yang kemudiannya ditolak/berganda.'}</li>
              <li>{en ? '"New since previous sync" = records first retrieved in the latest successful synchronisation.' : '"Baharu sejak sync lepas" = rekod yang pertama kali diambil dalam synchronisation berjaya terakhir.'}</li>
              <li>{en ? 'Operational indicators (registration, investigation, action, overdue, late, incomplete, geocoding, completed) count cases notified within the selected scope. They OVERLAP: "no documented action" includes pending-registration and overdue cases.' : 'Penunjuk operasi (pendaftaran, siasatan, tindakan, tertunggak, lewat, tidak lengkap, geokod, selesai) mengira kes yang dinotifikasi dalam skop dipilih. Penunjuk BERTINDIH: "tiada tindakan direkodkan" merangkumi kes belum daftar dan kes tertunggak.'}</li>
              <li>{en ? 'Overdue = the deadline of an ACTIVE, approved disease rule has passed with no documented action. Rules pending verification produce no deadline.' : 'Tertunggak = tarikh akhir peraturan penyakit yang AKTIF telah lepas tanpa tindakan didokumenkan. Peraturan belum disahkan tidak menjana tarikh akhir.'}</li>
              <li>{en ? 'Late notification is assessed only when an active rule, a diagnosis date and a notification time all exist; otherwise the case is "not assessable", never "late".' : 'Notifikasi lewat dinilai hanya jika peraturan aktif, tarikh diagnosis dan masa notifikasi wujud; jika tidak, kes "tidak boleh dinilai", bukan "lewat".'}</li>
              <li>{en ? 'Active alerts = New, Acknowledged or Under Verification. Confirmed outbreaks = confirmed by an authorised officer and not yet resolved.' : 'Amaran aktif = Baharu, Diakui atau Dalam verifikasi. Wabak disahkan = disahkan oleh pegawai berkuasa dan belum diselesaikan.'}</li>
            </ul>
          </details>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card
              className="lg:col-span-1"
              title={<span className="flex items-center gap-2"><Siren size={16} className="text-red-600" /> Early Warning Surveillance</span>}
              actions={<Badge tone={data.active_alerts.length ? 'red' : 'green'}>{data.active_alerts.length} {en ? 'alerts' : 'amaran'}</Badge>}
              bodyClass="p-0"
            >
              {data.active_alerts.length ? (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.active_alerts.map((a) => (
                    <li key={a.id}>
                      <button className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50" onClick={() => nav(`/ews?id=${a.id}`)}>
                        <div className="flex flex-wrap items-center gap-1.5"><SeverityBadge s={a.severity} /><AlertStatusBadge s={a.status} /></div>
                        <div className="mt-1 text-sm font-semibold">{a.disease_name} — {a.locality ?? (a.mukim ? `Mukim ${a.mukim}` : 'Daerah')}</div>
                        <div className="text-xs text-slate-600 dark:text-slate-300">{a.trigger}</div>
                        {a.recommended_actions[0] && <div className="mt-0.5 text-[11px] muted">{en ? 'Suggested' : 'Cadangan'}: {a.recommended_actions[0]}</div>}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <div className="px-4 py-8 text-center text-sm muted">{en ? 'No active alerts.' : 'Tiada amaran aktif.'}</div>}
            </Card>
            <Card title={en ? 'Daily disease notification (today)' : 'Notifikasi penyakit hari ini'} subtitle={fmtDate(data.today)}>
              {data.today_by_disease.length ? <BarSimple data={data.today_by_disease.map((d) => ({ label: short(d.key, d.name), count: d.count }))} height={250} name={en ? 'Cases' : 'Bilangan kes'} /> : <div className="py-10 text-center text-sm muted">{t('c.no_data')}</div>}
            </Card>
            <Card title={en ? 'Notification trend — last 7 days' : 'Trend notifikasi — 7 hari'} subtitle={data.baseline_note}>
              <TrendChart data={data.trend.map((d) => ({ ...d, date: d.date.slice(8, 10) + '/' + d.date.slice(5, 7) }))} height={250} labels={{ count: en ? 'Notifications' : 'Notifikasi', baseline: 'Baseline' }} />
            </Card>
          </div>
          {data.data_quality_score != null && (
            <Notice tone={data.data_quality_score >= 85 ? 'blue' : 'amber'}>
              {en ? 'Data quality score (scope)' : 'Skor kualiti data (skop)'}: <b>{data.data_quality_score}%</b> — {en ? 'see Synchronisation History → Data Quality for the transparent calculation.' : 'lihat Sejarah Synchronisation → Kualiti Data untuk kaedah pengiraan.'}
            </Notice>
          )}
        </>
      )}
    </div>
  );
}
