import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Copy, Download, FileSpreadsheet, MessageCircle, Printer } from 'lucide-react';
import { useApp, useData } from '../state/app';
import { Badge, Button, Card, Input, Loading, Notice, Select } from '../components/ui';
import { addDays, epiWeek, klDate, klDateTime, weeksInEpiYear } from '../lib/time';
import { copyText, downloadBlob } from '../lib/utils';

export function DailyReportPage() {
  const { provider, t, lang, notify } = useApp();
  const en = lang === 'en';
  const nav = useNavigate();
  const today = klDate(Date.now());
  const [date, setDate] = useState(today);
  const [at, setAt] = useState<number | undefined>(undefined);
  const { data, loading } = useData(() => provider.dailyReport(date, at), [date, at]);
  const arch = useData(() => provider.reportArchive(), []);
  const [q, setQ] = useState('');
  const copy = async (s: string) => notify((await copyText(s)) ? t('c.copied') : 'Gagal menyalin');
  const entries = (arch.data ?? []).filter((e) => !q || `${e.title} ${e.epiweek} ${e.type}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2 no-print">
        <div>
          <h1 className="text-lg font-bold text-navy-800 dark:text-white">{t('nav.daily_report')}</h1>
          <p className="text-xs muted">{en ? 'Generated deterministically from database records after each scheduled synchronisation. Report language: Bahasa Melayu.' : 'Dijana secara deterministik daripada rekod pangkalan data selepas setiap synchronisation berjadual.'}</p>
        </div>
        <Input type="date" className="w-44" value={date} max={today} onChange={(e) => { setDate(e.target.value || today); setAt(undefined); }} />
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <Card className="print-area" title={<span className="flex flex-wrap items-center gap-2">LAPORAN HARIAN SURVELAN {data?.provisional && <Badge tone="amber">{en ? 'PROVISIONAL (2330H)' : 'SEMENTARA (2330H)'}</Badge>} {data?.stale && <Badge tone="red">{en ? 'STALE DATA' : 'DATA LAPUK'}</Badge>}</span>} subtitle={data ? `${data.epiweek} · ${en ? 'sync' : 'sync'} ${data.slot ?? '—'} · ${t('c.generated')} ${klDateTime(data.generated_at)}` : ''}
            actions={data && (
              <div className="flex flex-wrap gap-2 no-print">
                <Button size="sm" variant="secondary" onClick={() => copy(data.text)}><Copy size={14} /> {t('c.copy')}</Button>
                <Button size="sm" variant="secondary" onClick={() => window.print()}><Printer size={14} /> {t('c.print')}</Button>
                <Button size="sm" variant="secondary" onClick={() => downloadBlob(new Blob([data.text], { type: 'text/plain;charset=utf-8' }), `laporan-harian-${data.date}-${data.slot ?? ''}.txt`)}><Download size={14} /> .txt</Button>
              </div>
            )}>
            {loading && !data ? <Loading /> : data && <pre className="whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed">{data.text}</pre>}
          </Card>
        </div>
        <div className="space-y-3 no-print">
          <Card title={<span className="flex items-center gap-2"><MessageCircle size={16} className="text-emerald-600" /> {en ? 'WhatsApp report generator' : 'Penjana laporan WhatsApp'}</span>} actions={data && <Button size="sm" onClick={() => copy(data.whatsapp)}><Copy size={14} /> {en ? 'Copy report' : 'Salin laporan'}</Button>}>
            {data && <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap rounded-lg bg-emerald-50 p-3 font-sans text-[12px] leading-relaxed text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-100">{data.whatsapp}</pre>}
            <Notice tone="grey" className="mt-2">{en ? 'Aggregated, de-identified summary only. EpiWatch never sends reports automatically to WhatsApp or other external platforms — copy and share manually through approved channels.' : 'Ringkasan agregat tanpa pengenal sahaja. EpiWatch tidak menghantar laporan secara automatik ke WhatsApp atau platform luar — salin dan kongsi secara manual melalui saluran yang diluluskan.'}</Notice>
          </Card>
          <Card title={en ? 'Report archive' : 'Arkib laporan'} bodyClass="p-0">
            <div className="p-3"><input className="input h-8 text-xs" placeholder={en ? 'Search date, ME, type…' : 'Cari tarikh, ME, jenis…'} value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <ul className="max-h-80 divide-y divide-slate-100 overflow-auto dark:divide-slate-800">
              {entries.map((e) => (
                <li key={e.id}>
                  <button className="w-full px-3 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800" onClick={() => {
                    if (e.type === 'weekly') { const [y, w] = e.epiweek.replace('ME ', '').split('/'); nav(`/reports/weekly?year=${w}&week=${y}`); return; }
                    setDate(e.date);
                    setAt(Date.parse(e.generated_at));
                  }}>
                    <div className="font-medium">{e.title}</div>
                    <div className="muted">{e.epiweek} · {e.type}{e.provisional ? (en ? ' · provisional' : ' · sementara') : ''}</div>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}

export function WeeklyReportPage() {
  const { provider, t, lang, notify, can } = useApp();
  const en = lang === 'en';
  const [params, setParams] = useSearchParams();
  const prev = epiWeek(addDays(epiWeek(klDate(Date.now())).start, -1));
  const year = Number(params.get('year') ?? prev.year);
  const week = Number(params.get('week') ?? prev.week);
  const { data, loading } = useData(() => provider.weeklyReport(year, week), [year, week]);
  const copy = async (s: string) => notify((await copyText(s)) ? t('c.copied') : 'Gagal menyalin');
  const exportXlsx = async () => {
    if (!data) return;
    const { default: writeXlsxFile } = await import('write-excel-file/browser');
    const rows = [
      [{ value: `Laporan Mingguan ME ${week}/${year} — PKD Segamat`, fontWeight: 'bold' as const }],
      ['Penyakit', 'ME semasa', 'ME sebelumnya', 'ME sama tahun lepas', 'Kumulatif'].map((h) => ({ value: h, fontWeight: 'bold' as const })),
      ...data.table.map((r) => [{ value: r.disease }, { value: r.this_week }, { value: r.prev_week }, { value: r.same_week_last_year ?? '' }, { value: r.cumulative }])
    ];
    downloadBlob(await (writeXlsxFile as any)(rows).toBlob(), `laporan-mingguan-ME${week}-${year}.xlsx`);
  };
  const years = [prev.year, prev.year - 1, prev.year - 2];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2 no-print">
        <div>
          <h1 className="text-lg font-bold text-navy-800 dark:text-white">{t('nav.weekly_report')}</h1>
          <p className="text-xs muted">{en ? 'MOH epidemiological calendar (Sunday–Saturday weeks).' : 'Kalendar epidemiologi KKM (minggu Ahad–Sabtu).'}</p>
        </div>
        <div className="flex gap-2">
          <Select value={String(year)} onChange={(e) => setParams({ year: e.target.value, week: String(week) })} options={years.map((y) => ({ value: String(y), label: String(y) }))} />
          <Select value={String(week)} onChange={(e) => setParams({ year: String(year), week: e.target.value })} options={Array.from({ length: weeksInEpiYear(year) }, (_, i) => ({ value: String(i + 1), label: `ME ${i + 1}` }))} />
        </div>
      </div>
      <Card className="print-area" title={`LAPORAN MINGGUAN — ME ${week}/${year}`} subtitle={data ? `${t('c.generated')} ${klDateTime(data.generated_at)}` : ''} actions={data && (
        <div className="flex flex-wrap gap-2 no-print">
          <Button size="sm" variant="secondary" onClick={() => copy(data.text)}><Copy size={14} /> {t('c.copy')}</Button>
          <Button size="sm" variant="secondary" onClick={() => window.print()}><Printer size={14} /> {t('c.print')}</Button>
          {can('export_aggregate') && <Button size="sm" variant="secondary" onClick={exportXlsx}><FileSpreadsheet size={14} /> Excel</Button>}
        </div>
      )}>
        {loading && !data ? <Loading /> : data && <pre className="whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed">{data.text}</pre>}
      </Card>
    </div>
  );
}
