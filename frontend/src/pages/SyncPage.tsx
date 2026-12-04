import { useState, type ChangeEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Bell, FileUp, RefreshCw, Trash2, Upload } from 'lucide-react';
import type { ImportPreview } from '../lib/types';
import { useApp, useData } from '../state/app';
import { Badge, Button, Card, Loading, Notice, Segmented, Stat } from '../components/ui';
import { IMPORT_FIELDS, type PreviewWithSummary } from '../data/importer';
import { DQ_LABELS } from '../engine/derive';
import { klDateTime, klHourLabel } from '../lib/time';
import { downloadBlob, toCsv } from '../lib/utils';

const MODES: Record<string, [string, string]> = {
  A: ['Mod A — Integrasi rasmi (API / pertukaran data diluluskan)', 'Mode A — Official integration (approved API / data exchange)'],
  B: ['Mod B — Automasi baca-sahaja diluluskan (Playwright)', 'Mode B — Approved read-only automation (Playwright)'],
  C: ['Mod C — Import manual (Excel / CSV / JSON)', 'Mode C — Manual import (Excel / CSV / JSON)'],
  D: ['Mod D — Demonstrasi (data sintetik)', 'Mode D — Demonstration (synthetic data)']
};

function History() {
  const { provider, sync, can, runSync, syncing, lang, bump, notify, mode } = useApp();
  const en = lang === 'en';
  const nav = useNavigate();
  const local = mode === 'local';
  const { data, loading } = useData(() => provider.syncRuns(), []);
  const lastFailed = sync?.last_run?.status === 'failed';
  const toggleFail = async () => {
    await provider.demoSetFailure?.(!lastFailed);
    bump();
    notify(!lastFailed ? (en ? 'Simulated source-system failure ON' : 'Simulasi kegagalan sistem sumber DIHIDUPKAN') : (en ? 'Simulation OFF' : 'Simulasi DIMATIKAN'));
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-3">
        <Card title={en ? 'Synchronisation status' : 'Status synchronisation'} className="lg:col-span-2">
          {sync && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                <Stat label={en ? 'Last successful' : 'Berjaya terakhir'} value={sync.last_success ? klHourLabel(sync.last_success.started_at) : '—'} sub={sync.last_success ? klDateTime(sync.last_success.started_at) : ''} tone={sync.stale ? 'red' : 'green'} />
                <Stat label={en ? 'Next scheduled' : 'Jadual seterusnya'} value={klHourLabel(sync.next_scheduled)} sub={klDateTime(sync.next_scheduled)} />
                <Stat label={en ? 'New / updated (last)' : 'Baharu / dikemas kini (terakhir)'} value={sync.last_success ? `${sync.last_success.new_records} / ${sync.last_success.updated_records}` : '—'} tone="blue" />
                <Stat label={en ? 'Duplicates / duration' : 'Berganda / tempoh'} value={sync.last_success ? `${sync.last_success.duplicates} / ${(sync.last_success.duration_ms / 1000).toFixed(1)}s` : '—'} tone="grey" />
              </div>
              <div className="text-xs">
                <div><b>{MODES[sync.source_mode][en ? 1 : 0]}</b></div>
                <div className="muted">{en ? 'Schedule' : 'Jadual'}: {sync.schedule.join(', ')} ({sync.timezone}) · cron: <code>0 8 * * *</code>, <code>0 13 * * *</code>, <code>0 17 * * *</code>, <code>30 23 * * *</code></div>
                <div className="muted">{local
                  ? (en ? 'Real-data mode on this device: each loaded eNotifikasi export counts as an update. At every slot the app shows a reminder until a newer file is loaded. Fully automatic retrieval requires the server version installed inside the MOH network with written approval (see docs/ENOTIFIKASI_INTEGRATION.md).' : 'Mod Data Sebenar dalam peranti ini: setiap fail eksport eNotifikasi yang dimuat naik dikira sebagai satu kemas kini. Pada setiap slot, aplikasi memaparkan peringatan sehingga fail lebih baharu dimuat naik. Pengambilan automatik sepenuhnya memerlukan versi pelayan dipasang dalam rangkaian KKM dengan kelulusan bertulis (lihat docs/ENOTIFIKASI_INTEGRATION.md).')
                  : (en ? 'Runs on the backend server (continues when the dashboard is closed). Overlapping jobs are prevented; failures retain the last good data.' : 'Berjalan di pelayan backend (diteruskan walaupun dashboard ditutup). Kerja bertindih dielakkan; kegagalan mengekalkan data baik terakhir.')}</div>
              </div>
              {!sync.integration_verified && <Notice tone="amber">{en ? 'Live eNotifikasi integration has NOT been verified (connectivity, authorisation, field mapping and reconciliation pending). No claim of live integration is made.' : 'Integrasi langsung eNotifikasi BELUM disahkan (sambungan, kebenaran, pemetaan medan dan rekonsiliasi belum selesai). Tiada dakwaan integrasi langsung dibuat.'}</Notice>}
              <div className="flex flex-wrap gap-2">
                {local && can('import_data') && <Button onClick={() => nav('/sync?tab=import')}><Upload size={14} /> {en ? 'Load latest export' : 'Muat naik data terkini'}</Button>}
                {!local && can('trigger_sync') && <Button onClick={runSync} disabled={syncing}><RefreshCw size={14} className={syncing ? 'animate-spin' : ''} /> {en ? 'Refresh Now' : 'Kemas Kini Sekarang'}</Button>}
                {mode === 'demo' && can('trigger_sync') && <Button variant="secondary" onClick={toggleFail}>{lastFailed ? (en ? 'Restore source (demo)' : 'Pulihkan sumber (demo)') : (en ? 'Simulate source failure (demo)' : 'Simulasi kegagalan sumber (demo)')}</Button>}
              </div>
            </div>
          )}
        </Card>
        <Card title={en ? 'At 2330H' : 'Pada 2330H'}>
          <p className="text-xs text-slate-600 dark:text-slate-300">{en ? 'A provisional end-of-day report is generated. Notifications received between 2330H and midnight are reconciled during the next day\'s 0800H synchronisation.' : 'Laporan sementara akhir hari dijana. Notifikasi diterima antara 2330H dan tengah malam direkonsiliasi pada synchronisation 0800H keesokan hari.'}</p>
        </Card>
      </div>
      <Card title={en ? 'Synchronisation history & error log' : 'Sejarah synchronisation & log ralat'} bodyClass="p-0">
        {loading && !data ? <Loading /> : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-xs dark:divide-slate-800">
              <thead className="bg-slate-50 dark:bg-slate-900/60"><tr><th className="th">{en ? 'Started' : 'Mula'}</th><th className="th">{en ? 'Trigger' : 'Pencetus'}</th><th className="th">Slot</th><th className="th">Status</th><th className="th">{en ? 'New' : 'Baharu'}</th><th className="th">{en ? 'Updated' : 'Dikemas kini'}</th><th className="th">{en ? 'Duplicates' : 'Berganda'}</th><th className="th">{en ? 'Duration' : 'Tempoh'}</th><th className="th">{en ? 'Alerts' : 'Amaran'}</th><th className="th">{en ? 'Error' : 'Ralat'}</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data ?? []).slice(0, 60).map((r) => (
                  <tr key={r.id}>
                    <td className="td whitespace-nowrap">{klDateTime(r.started_at)}</td><td className="td">{r.trigger}</td><td className="td">{r.slot ?? '—'}</td>
                    <td className="td"><Badge tone={r.status === 'success' ? 'green' : r.status === 'failed' ? 'red' : r.status === 'running' ? 'purple' : 'grey'}>{r.status}</Badge></td>
                    <td className="td tabular">{r.new_records}</td><td className="td tabular">{r.updated_records}</td><td className="td tabular">{r.duplicates}</td><td className="td tabular">{(r.duration_ms / 1000).toFixed(1)}s</td><td className="td tabular">{r.alerts_created}</td>
                    <td className="td max-w-xs text-red-600">{r.error ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function ImportTab() {
  const { provider, can, bump, notify, lang, t, mode } = useApp();
  const en = lang === 'en';
  const nav = useNavigate();
  const local = mode === 'local';
  const [notif, setNotif] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'));
  const askNotif = async () => {
    try {
      setNotif(await Notification.requestPermission());
    } catch {
      setNotif('unsupported');
    }
  };
  const wipe = async () => {
    await provider.clearLocalData?.();
    setPv(null);
    setDone(null);
    bump();
    notify(en ? 'All records removed from this device\'s memory' : 'Semua rekod dipadam daripada memori peranti ini');
  };
  const [file, setFile] = useState<File | null>(null);
  const [pv, setPv] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  if (!can('import_data')) return <Notice tone="grey">{t('c.no_permission')}</Notice>;
  const load = async (f: File, mapping?: Record<string, string | null>) => {
    setBusy(true);
    setDone(null);
    try {
      setPv(await provider.importPreview(f, mapping));
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) { setFile(f); load(f); }
  };
  const commit = async () => {
    if (!pv) return;
    setBusy(true);
    try {
      const r = await provider.importCommit(pv);
      setDone(en ? `Imported: ${r.inserted} new, ${r.updated} updated, ${r.duplicates} skipped as duplicates.` : `Diimport: ${r.inserted} baharu, ${r.updated} dikemas kini, ${r.duplicates} dilangkau (berganda).`);
      setPv(null);
      bump();
      if (local) nav('/');
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const template = () => downloadBlob(new Blob(['﻿' + toCsv([IMPORT_FIELDS.map((f) => f.label)])], { type: 'text/csv' }), 'templat-import-epiwatch.csv');
  return (
    <div className="space-y-3">
      {local && (
        <Card title={en ? 'How to load real eNotifikasi data' : 'Cara memuat naik data sebenar eNotifikasi'}>
          <ol className="list-decimal space-y-1 pl-5 text-[13px]">
            <li>{en ? 'Open eNotifikasi in your browser and sign in with YOUR OWN account (EpiWatch never asks for or stores your eNotifikasi password).' : 'Buka eNotifikasi dalam pelayar dan log masuk dengan akaun ANDA sendiri (EpiWatch tidak meminta atau menyimpan kata laluan eNotifikasi).'}</li>
            <li>{en ? 'Open the notification list / report for PKD Segamat and export to Excel or CSV. For baselines and outbreak statistics, export at least the last 3 months (ideally 1–2 years).' : 'Buka senarai / laporan notifikasi PKD Segamat dan eksport ke Excel atau CSV. Untuk baseline dan statistik wabak, eksport sekurang-kurangnya 3 bulan terakhir (sebaiknya 1–2 tahun).'}</li>
            <li>{en ? 'Choose the file below, check the column mapping once, then import. Several files can be loaded; records are merged by notification ID.' : 'Pilih fail di bawah, semak pemetaan lajur sekali, kemudian import. Beberapa fail boleh dimuat naik; rekod digabung mengikut ID notifikasi.'}</li>
            <li>{en ? 'Repeat at 0800H, 1300H, 1700H and 2330H.' : 'Ulang pada 0800H, 1300H, 1700H dan 2330H.'}</li>
          </ol>
          <p className="mt-2 text-[11px] muted">{en ? 'Processed in this device\'s memory only. Nothing is uploaded; records disappear when the app is closed. Name, IC, phone and address columns are ignored automatically.' : 'Diproses dalam memori peranti ini sahaja. Tiada data dimuat naik; rekod hilang apabila aplikasi ditutup. Lajur nama, No. KP, telefon dan alamat diabaikan secara automatik.'}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {notif === 'default' && <Button size="sm" variant="secondary" onClick={askNotif}><Bell size={14} /> {en ? 'Allow reminder notifications' : 'Benarkan notifikasi peringatan'}</Button>}
            {notif === 'granted' && <Badge tone="green">{en ? 'Reminder notifications on' : 'Notifikasi peringatan aktif'}</Badge>}
            <Button size="sm" variant="secondary" onClick={wipe}><Trash2 size={14} /> {en ? 'Remove all data from this device' : 'Padam semua data dari peranti ini'}</Button>
          </div>
        </Card>
      )}
      {mode === 'demo' && <Notice tone="red">{en ? 'PUBLIC DEMO: do NOT upload real patient data here. Imported rows stay in this browser tab\'s memory only and are discarded on reload.' : 'DEMO AWAM: JANGAN muat naik data pesakit sebenar di sini. Rekod import kekal dalam memori tab pelayar ini sahaja dan dibuang apabila dimuat semula.'}</Notice>}
      <Card title={en ? 'Manual import of authorised exports (Mode C)' : 'Import manual eksport yang dibenarkan (Mod C)'} actions={<Button size="sm" variant="secondary" onClick={template}>{en ? 'CSV template' : 'Templat CSV'}</Button>}>
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 p-6 text-sm hover:border-teal-600 dark:border-slate-700">
          <FileUp className="text-teal-700" />
          <span>{file ? file.name : en ? 'Choose .xlsx, .xls, .csv or .json' : 'Pilih fail .xlsx, .xls, .csv atau .json'}</span>
          <input type="file" accept=".xlsx,.xls,.csv,.json,.htm,.html,.txt" className="hidden" onChange={pick} />
        </label>
        <p className="mt-2 text-[11px] muted">{en ? 'Direct identifiers (name, IC, phone, address) are ignored and never stored. Duplicates are flagged, never silently deleted.' : 'Pengenal langsung (nama, No. KP, telefon, alamat) diabaikan dan tidak disimpan. Rekod berganda ditanda, tidak dipadam secara senyap.'}</p>
      </Card>
      {busy && <Loading />}
      {done && <Notice tone="blue">{done}</Notice>}
      {pv && file && (
        <>
          <Card title={en ? 'Column mapping' : 'Pemetaan lajur'} subtitle={pv.ignored_identifier_columns.length ? `${en ? 'Ignored identifier columns' : 'Lajur pengenal diabaikan'}: ${pv.ignored_identifier_columns.join(', ')}` : undefined}>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {IMPORT_FIELDS.map((f) => (
                <label key={f.key} className="block">
                  <span className="label">{f.label}{f.required ? ' *' : ''}</span>
                  <select className="input" value={pv.mapping[f.key] ?? ''} onChange={(e) => load(file, { ...pv.mapping, [f.key]: e.target.value || null })}>
                    <option value="">— {en ? 'not mapped' : 'tidak dipetakan'} —</option>
                    {pv.columns.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </Card>
          <Card title={en ? 'Import preview & validation' : 'Pratonton & validasi import'} actions={<Button onClick={commit} disabled={busy || !pv.valid}>{en ? `Import ${pv.valid} records` : `Import ${pv.valid} rekod`}</Button>}>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              <Stat label={en ? 'Rows' : 'Baris'} value={pv.total} /><Stat label={en ? 'Valid' : 'Sah'} value={pv.valid} tone="green" />
              <Stat label={en ? 'Duplicates in file' : 'Berganda dalam fail'} value={pv.duplicates_in_file} tone="amber" /><Stat label={en ? 'Already in database' : 'Sudah wujud'} value={pv.duplicates_existing} tone="amber" />
            </div>
            {pv.errors.length > 0 && <div className="mt-3 max-h-40 overflow-auto rounded-lg bg-amber-50 p-2 text-xs dark:bg-amber-950/30">{pv.errors.slice(0, 200).map((e, i) => <div key={i}>{en ? 'Row' : 'Baris'} {e.row} · {e.field}: {e.message}</div>)}</div>}
            {(pv as PreviewWithSummary).column_summary && (
              <details className="mt-3 rounded-lg border border-slate-200 p-2 text-xs dark:border-slate-700">
                <summary className="cursor-pointer font-semibold">{en ? 'Column value summary (aggregate counts, to check status codes)' : 'Ringkasan nilai lajur (kiraan agregat, untuk semak kod status)'}</summary>
                <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {(pv as PreviewWithSummary).column_summary!.map((c) => (
                    <div key={c.column} className="rounded border border-slate-100 p-2 dark:border-slate-800" data-colsum={c.column}>
                      <div className="font-semibold">{c.column} <span className="muted">· {c.filled}/{pv.total} {en ? 'filled' : 'berisi'} · {c.distinct} {en ? 'distinct' : 'nilai unik'}</span></div>
                      {c.values ? <div className="muted">{c.values.map(([v, n]) => `${v} (${n})`).join(' · ')}</div> : <div className="muted">{en ? 'many distinct values' : 'banyak nilai unik'}</div>}
                    </div>
                  ))}
                </div>
              </details>
            )}
            <div className="mt-3 overflow-x-auto">
              <table className="min-w-full text-xs"><thead><tr><th className="th">ID</th><th className="th">{t('c.disease')}</th><th className="th">{t('df.notification')}</th><th className="th">Mukim</th><th className="th">{t('c.locality')}</th><th className="th">{t('c.status')}</th></tr></thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">{pv.sample.map((r) => <tr key={r.notification_id}><td className="td">{r.notification_id}</td><td className="td">{r.disease}</td><td className="td">{klDateTime(r.notified_at ?? null)}</td><td className="td">{r.mukim ?? '—'}</td><td className="td">{r.locality ?? '—'}</td><td className="td">{r.registration_status}</td></tr>)}</tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function QualityTab() {
  const { provider, lang } = useApp();
  const en = lang === 'en';
  const { data, loading } = useData(() => provider.dataQuality(), []);
  if (loading && !data) return <Loading />;
  if (!data) return null;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label={en ? 'Data quality score (30 days)' : 'Skor kualiti data (30 hari)'} value={data.score != null ? `${data.score}%` : '—'} tone={data.score != null && data.score >= 85 ? 'green' : 'amber'} />
        <Stat label={en ? 'Records assessed' : 'Rekod dinilai'} value={data.n} />
      </div>
      <Notice tone="grey">{data.method}</Notice>
      <Card title={en ? 'Components' : 'Komponen'} bodyClass="p-0">
        <table className="min-w-full text-sm"><thead><tr><th className="th">{en ? 'Check' : 'Semakan'}</th><th className="th">n</th><th className="th">%</th><th className="th">{en ? 'Weight' : 'Pemberat'}</th></tr></thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">{data.components.map((c) => <tr key={c.key}><td className="td">{DQ_LABELS[c.key]?.[en ? 1 : 0] ?? c.label}</td><td className="td tabular">{c.count}</td><td className="td tabular">{c.pct}</td><td className="td tabular">{c.weight}</td></tr>)}</tbody>
        </table>
      </Card>
      <Card title={en ? 'Flagged records (for reconciliation — never auto-deleted)' : 'Rekod ditanda (untuk rekonsiliasi — tidak dipadam automatik)'} bodyClass="p-0">
        <div className="max-h-96 overflow-auto">
          <table className="min-w-full text-xs"><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{data.flagged.slice(0, 100).map((c) => <tr key={c.id}><td className="td font-mono">{c.case_ref}</td><td className="td">{c.disease_name}</td><td className="td">{c.dq_flags.map((f) => DQ_LABELS[f]?.[en ? 1 : 0] ?? f).join('; ')}</td></tr>)}</tbody></table>
        </div>
      </Card>
    </div>
  );
}

function AuditTab() {
  const { provider, can, t } = useApp();
  const { data } = useData(() => (can('view_audit') ? provider.auditLog() : Promise.resolve([])), []);
  if (!can('view_audit')) return <Notice tone="grey">{t('c.no_permission')}</Notice>;
  return (
    <Card bodyClass="p-0">
      <div className="max-h-[70vh] overflow-auto">
        <table className="min-w-full text-xs"><thead><tr><th className="th">Masa</th><th className="th">Pengguna</th><th className="th">Tindakan</th><th className="th">Entiti</th><th className="th">Butiran</th></tr></thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">{(data ?? []).map((a, i) => <tr key={i}><td className="td whitespace-nowrap">{klDateTime(a.at)}</td><td className="td">{a.user}</td><td className="td">{a.action}</td><td className="td">{a.entity}{a.entity_id ? `:${a.entity_id}` : ''}</td><td className="td break-all">{a.detail}</td></tr>)}</tbody>
        </table>
      </div>
    </Card>
  );
}

type Tab = 'history' | 'import' | 'quality' | 'audit';
export default function SyncPage() {
  const { t, lang } = useApp();
  const en = lang === 'en';
  const [params, setParams] = useSearchParams();
  const q = params.get('tab');
  const tab: Tab = q === 'import' || q === 'quality' || q === 'audit' ? q : 'history';
  const setTab = (v: Tab) => setParams(v === 'history' ? {} : { tab: v }, { replace: true });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-lg font-bold text-navy-800 dark:text-white">{t('nav.sync')}</h1>
        <Segmented value={tab} onChange={setTab} options={[{ value: 'history', label: en ? 'History' : 'Sejarah' }, { value: 'import', label: 'Import' }, { value: 'quality', label: en ? 'Data quality' : 'Kualiti data' }, { value: 'audit', label: 'Audit' }]} />
      </div>
      {tab === 'history' && <History />}
      {tab === 'import' && <ImportTab />}
      {tab === 'quality' && <QualityTab />}
      {tab === 'audit' && <AuditTab />}
    </div>
  );
}
