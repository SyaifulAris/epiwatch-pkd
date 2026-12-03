import { useState } from 'react';
import type { DiseaseRule, Priority } from '../lib/types';
import { useApp, useData } from '../state/app';
import { Badge, Button, Card, Input, Loading, Modal, Notice, Select } from '../components/ui';
import { PriorityBadge } from '../components/badges';
import { klDateTime } from '../lib/time';

export default function Rules() {
  const { provider, t, can, lang, bump, notify, mode } = useApp();
  const [confirmAll, setConfirmAll] = useState(false);
  const en = lang === 'en';
  const { data, loading } = useData(() => provider.listRules(), []);
  const [edit, setEdit] = useState<DiseaseRule | null>(null);
  const canEdit = can('edit_rules');
  const save = async () => {
    if (!edit) return;
    try {
      await provider.saveRule(edit);
      setEdit(null);
      bump();
      notify(t('c.save'));
    } catch (e) {
      notify((e as Error).message);
    }
  };
  const approve = async (code: string, activate: boolean) => {
    try {
      await provider.approveRule(code, activate);
      setEdit(null);
      bump();
      notify(activate ? (en ? 'Rule verified and activated' : 'Peraturan disahkan dan diaktifkan') : (en ? 'Rule set to draft' : 'Peraturan ditetapkan sebagai draf'));
    } catch (e) {
      notify((e as Error).message);
    }
  };
  const activateAll = async () => {
    try {
      for (const r of data ?? []) if (r.status !== 'active') await provider.approveRule(r.code, true);
      setConfirmAll(false);
      bump();
      notify(en ? 'All rules verified and activated' : 'Semua peraturan disahkan dan diaktifkan');
    } catch (e) {
      notify((e as Error).message);
    }
  };
  const num = (v: string) => (v === '' ? null : Number(v));
  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-lg font-bold text-navy-800 dark:text-white">{t('nav.rules')}</h1>
        <p className="text-xs muted">{en ? 'Disease-specific, configurable surveillance rules. The same outbreak definition is never applied to all diseases.' : 'Peraturan surveilans khusus penyakit yang boleh dikonfigurasi. Definisi wabak yang sama tidak digunakan untuk semua penyakit.'}</p>
      </div>
      <Notice tone="amber">{en ? 'No official MOH outbreak threshold or mandatory deadline is invented by EpiWatch. Rules ship as DRAFT · PENDING VERIFICATION and remain inactive until the District Epidemiologist enters the verified guideline values (Act 342, Case Definitions for Infectious Diseases in Malaysia, current MOH guidelines) and approves them. Demo mode activates labelled demo parameters only.' : 'EpiWatch tidak mereka ambang wabak atau tempoh wajib rasmi KKM. Peraturan dibekalkan sebagai DRAF · BELUM DISAHKAN dan kekal tidak aktif sehingga Pakar Epidemiologi Daerah memasukkan nilai garis panduan yang disahkan (Akta 342, Case Definitions for Infectious Diseases in Malaysia, garis panduan KKM semasa) dan meluluskannya. Mod demo hanya mengaktifkan parameter demo berlabel.'}</Notice>
      {mode === 'local' && can('approve_rules') && (data ?? []).some((r) => r.status !== 'active') && (
        <Card>
          <p className="text-[13px]">{en ? 'Template values (deadlines, cluster sizes, windows, statistical thresholds) are starting suggestions, not official values. Open each rule to adjust it, then verify & activate — or activate all at once after reviewing them.' : 'Nilai templat (tempoh, saiz kluster, tetingkap masa, ambang statistik) ialah cadangan permulaan, bukan nilai rasmi. Buka setiap peraturan untuk melaras, kemudian sahkan & aktifkan — atau aktifkan semua sekali gus selepas disemak.'}</p>
          {!confirmAll ? (
            <Button className="mt-3" variant="navy" onClick={() => setConfirmAll(true)}>{en ? 'Verify & activate all rules' : 'Sahkan & aktifkan semua peraturan'}</Button>
          ) : (
            <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-[13px] dark:border-amber-800 dark:bg-amber-950/30">
              <p>{en ? 'I confirm, as District Epidemiologist, that I have reviewed these values against the current MOH guidelines for use at PKD Segamat. The approval is recorded with my name and time.' : 'Saya mengesahkan, sebagai Pakar Epidemiologi Daerah, bahawa saya telah menyemak nilai ini berbanding garis panduan KKM semasa untuk kegunaan PKD Segamat. Kelulusan direkod bersama nama dan masa.'}</p>
              <div className="mt-2 flex gap-2"><Button variant="navy" onClick={activateAll}>{en ? 'Confirm & activate' : 'Sahkan & aktifkan'}</Button><Button variant="secondary" onClick={() => setConfirmAll(false)}>{t('c.cancel', en ? 'Cancel' : 'Batal')}</Button></div>
            </div>
          )}
        </Card>
      )}
      {loading && !data && <Loading />}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {(data ?? []).map((r) => (
          <button key={r.code} className="card p-3 text-left hover:shadow-md" onClick={() => setEdit(r)}>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={r.status === 'active' ? 'green' : r.status === 'draft' ? 'grey' : 'red'}>{r.status === 'active' ? (en ? 'Active' : 'Aktif') : r.status === 'draft' ? (en ? 'Draft (inactive)' : 'Draf (tidak aktif)') : 'Retired'}</Badge>
              <Badge tone={r.verification === 'verified' ? 'teal' : 'amber'}>{r.verification === 'verified' ? t('c.verified') : t('c.pending_verification')}</Badge>
              {r.demo_only && <Badge tone="amber">DEMO</Badge>}
              <PriorityBadge p={r.priority} />
            </div>
            <div className="mt-1.5 font-semibold">{r.name_ms}</div>
            <div className="text-[11px] muted">{r.code} · {r.name_en}</div>
            <ul className="mt-2 space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
              <li>{en ? 'Notification deadline' : 'Tempoh notifikasi'}: {r.notification_deadline_hours != null ? `${r.notification_deadline_hours} j` : t('c.no_deadline')}</li>
              <li>{en ? 'Investigation deadline' : 'Tempoh siasatan'}: {r.investigation_deadline_hours != null ? `${r.investigation_deadline_hours} j` : t('c.no_deadline')}</li>
              <li>{r.single_case_alert ? (en ? 'Single-case urgent alert' : 'Amaran segera kes tunggal') : (en ? 'No single-case alert' : 'Tiada amaran kes tunggal')}</li>
              <li>{en ? 'Cluster' : 'Kluster'}: {r.cluster.enabled ? `≥${r.cluster.min_cases} / ${r.cluster.window_days} ${en ? 'days' : 'hari'} / ${r.cluster.group_by}${r.cluster.group_by === 'radius' ? ` ${r.cluster.radius_m} m` : ''}` : en ? 'off' : 'tidak aktif'}</li>
              <li>{en ? 'Statistical' : 'Statistik'}: {r.statistical.enabled ? `${r.statistical.method} (${r.statistical.level}, ${r.statistical.threshold})` : en ? 'off' : 'tidak aktif'}</li>
            </ul>
          </button>
        ))}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} size="xl" title={edit ? `${edit.code} — ${edit.name_ms}` : ''}
        footer={edit && (
          <>
            {can('approve_rules') && <Button variant="secondary" onClick={() => approve(edit.code, false)}>{en ? 'Set as draft (deactivate)' : 'Jadikan draf (nyahaktif)'}</Button>}
            {can('approve_rules') && <Button variant="navy" onClick={() => approve(edit.code, true)}>{en ? 'Verify & activate' : 'Sahkan & aktifkan'}</Button>}
            {canEdit && <Button onClick={save}>{t('c.save')}</Button>}
          </>
        )}>
        {edit && (
          <fieldset disabled={!canEdit} className="space-y-3">
            {edit.approved_at && <Notice tone="blue">{en ? 'Approved by' : 'Diluluskan oleh'} {edit.approved_by} · {klDateTime(edit.approved_at)}</Notice>}
            <div className="grid gap-3 sm:grid-cols-3">
              <Input label="Nama (BM)" value={edit.name_ms} onChange={(e) => setEdit({ ...edit, name_ms: e.target.value })} />
              <Input label="Name (EN)" value={edit.name_en} onChange={(e) => setEdit({ ...edit, name_en: e.target.value })} />
              <Select label={t('c.priority')} value={edit.priority} onChange={(e) => setEdit({ ...edit, priority: e.target.value as Priority })} options={(['critical', 'high', 'medium', 'low'] as Priority[]).map((p) => ({ value: p, label: t(`pri.${p}`) }))} />
            </div>
            <label className="block"><span className="label">{en ? 'Case definition' : 'Definisi kes'}</span><textarea className="input min-h-[70px]" value={edit.case_definition} onChange={(e) => setEdit({ ...edit, case_definition: e.target.value })} /></label>
            <div className="grid gap-3 sm:grid-cols-3">
              <Input type="number" min={0} label={en ? 'Notification deadline (h)' : 'Tempoh notifikasi (jam)'} value={edit.notification_deadline_hours ?? ''} onChange={(e) => setEdit({ ...edit, notification_deadline_hours: num(e.target.value) })} />
              <Input type="number" min={0} label={en ? 'Investigation deadline (h)' : 'Tempoh siasatan (jam)'} value={edit.investigation_deadline_hours ?? ''} onChange={(e) => setEdit({ ...edit, investigation_deadline_hours: num(e.target.value) })} />
              <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={edit.single_case_alert} onChange={(e) => setEdit({ ...edit, single_case_alert: e.target.checked })} /> {en ? 'Single case triggers urgent alert' : 'Kes tunggal mencetuskan amaran segera'}</label>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={edit.cluster.enabled} onChange={(e) => setEdit({ ...edit, cluster: { ...edit.cluster, enabled: e.target.checked } })} /> {en ? 'Temporal / spatial clustering' : 'Kluster temporal / spatial'}</label>
              <div className="mt-2 grid gap-3 sm:grid-cols-5">
                <Input type="number" min={1} label={en ? 'Alert threshold (cases)' : 'Ambang amaran (kes)'} value={edit.cluster.min_cases} onChange={(e) => setEdit({ ...edit, cluster: { ...edit.cluster, min_cases: Number(e.target.value) } })} />
                <Input type="number" min={1} label={en ? 'Temporal window (days)' : 'Tetingkap masa (hari)'} value={edit.cluster.window_days} onChange={(e) => setEdit({ ...edit, cluster: { ...edit.cluster, window_days: Number(e.target.value) } })} />
                <Select label={en ? 'Group by' : 'Kumpulan'} value={edit.cluster.group_by} onChange={(e) => setEdit({ ...edit, cluster: { ...edit.cluster, group_by: e.target.value as DiseaseRule['cluster']['group_by'] } })} options={[{ value: 'locality', label: en ? 'Locality' : 'Lokaliti' }, { value: 'institution', label: en ? 'Institution' : 'Institusi' }, { value: 'radius', label: en ? 'Radius (DBSCAN)' : 'Radius (DBSCAN)' }]} />
                <Input type="number" min={50} label={en ? 'Radius (m)' : 'Radius (m)'} value={edit.cluster.radius_m} onChange={(e) => setEdit({ ...edit, cluster: { ...edit.cluster, radius_m: Number(e.target.value) } })} />
                <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={edit.cluster.require_linkage} onChange={(e) => setEdit({ ...edit, cluster: { ...edit.cluster, require_linkage: e.target.checked } })} /> {en ? 'Requires epi linkage' : 'Perlu pautan epid'}</label>
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={edit.statistical.enabled} onChange={(e) => setEdit({ ...edit, statistical: { ...edit.statistical, enabled: e.target.checked } })} /> {en ? 'Statistical aberration detection' : 'Pengesanan aberasi statistik'}</label>
              <div className="mt-2 grid gap-3 sm:grid-cols-4">
                <Select label={en ? 'Method' : 'Kaedah'} value={edit.statistical.method} onChange={(e) => setEdit({ ...edit, statistical: { ...edit.statistical, method: e.target.value as DiseaseRule['statistical']['method'] } })} options={[{ value: 'poisson', label: 'Poisson (α)' }, { value: 'ears_c2', label: 'EARS C2 (z)' }, { value: 'moving_average', label: 'Moving average (k·SD)' }, { value: 'historical_limits', label: 'Historical limits (k·SD)' }, { value: 'farrington', label: 'Farrington Flexible (backend)' }]} />
                <Input type="number" step="any" label={en ? 'Threshold' : 'Ambang'} value={edit.statistical.threshold} onChange={(e) => setEdit({ ...edit, statistical: { ...edit.statistical, threshold: Number(e.target.value) } })} />
                <Input type="number" min={1} label={en ? 'Minimum cases' : 'Kes minimum'} value={edit.statistical.min_cases} onChange={(e) => setEdit({ ...edit, statistical: { ...edit.statistical, min_cases: Number(e.target.value) } })} />
                <Select label={en ? 'Level' : 'Peringkat'} value={edit.statistical.level} onChange={(e) => setEdit({ ...edit, statistical: { ...edit.statistical, level: e.target.value as 'district' | 'mukim' } })} options={[{ value: 'district', label: en ? 'District' : 'Daerah' }, { value: 'mukim', label: 'Mukim' }]} />
              </div>
              <p className="mt-1 text-[11px] muted">{en ? 'Choose the method according to historical data availability, seasonality, distribution and reporting completeness.' : 'Pilih kaedah mengikut ketersediaan data sejarah, bermusim, taburan dan kelengkapan pelaporan.'}</p>
            </div>
            <label className="block"><span className="label">{en ? 'Outbreak verification criteria' : 'Kriteria verifikasi wabak'}</span><textarea className="input min-h-[60px]" value={edit.outbreak_verification} onChange={(e) => setEdit({ ...edit, outbreak_verification: e.target.value })} /></label>
            <label className="block"><span className="label">{en ? 'Recommended public health actions (one per line)' : 'Cadangan tindakan kesihatan awam (satu setiap baris)'}</span><textarea className="input min-h-[90px]" value={edit.recommended_actions.join('\n')} onChange={(e) => setEdit({ ...edit, recommended_actions: e.target.value.split('\n').filter((x) => x.trim()) })} /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label={en ? 'Guideline title' : 'Tajuk garis panduan'} value={edit.guideline_title} onChange={(e) => setEdit({ ...edit, guideline_title: e.target.value })} />
              <Input label={en ? 'Guideline edition' : 'Edisi garis panduan'} value={edit.guideline_edition} onChange={(e) => setEdit({ ...edit, guideline_edition: e.target.value })} />
              <Input type="date" label={en ? 'Effective date' : 'Tarikh berkuat kuasa'} value={edit.effective_date ?? ''} onChange={(e) => setEdit({ ...edit, effective_date: e.target.value || null })} />
              <Input type="url" label={en ? 'Reference URL' : 'URL rujukan'} value={edit.reference_url} onChange={(e) => setEdit({ ...edit, reference_url: e.target.value })} placeholder="https://" />
            </div>
          </fieldset>
        )}
      </Modal>
    </div>
  );
}
