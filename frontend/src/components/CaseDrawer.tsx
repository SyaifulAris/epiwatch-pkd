import { useState, type ReactNode } from 'react';
import type { CaseView, WorkflowPatch } from '../lib/types';
import { useApp, useData } from '../state/app';
import { Badge, Button, Loading, Modal, Notice, Select } from './ui';
import { CategoryBadge, PriorityBadge } from './badges';
import { Elapsed } from './Elapsed';
import { fmtDate, klDateTime } from '../lib/time';
import { DQ_LABELS } from '../engine/derive';
import { cn } from '../lib/utils';

const SOURCE = new Set(['notification_id', 'registration_no', 'disease', 'case_classification', 'age', 'sex', 'nationality', 'onset_date', 'diagnosis_date', 'notified_at', 'received_at', 'facility', 'lab_confirmed', 'admitted', 'outcome', 'registration_status', 'registered_at', 'investigation_status', 'first_action_at', 'mukim', 'locality', 'premise_category', 'institution']);

export function CaseDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { provider, t, can, bump, notify, lang } = useApp();
  const { data: c, loading } = useData(() => (id ? provider.getCase(id) : Promise.resolve(null)), [id]);
  const officers = useData(() => provider.officers(), []);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const en = lang === 'en';
  const act = async (p: WorkflowPatch) => {
    if (!id) return;
    setBusy(true);
    try {
      await provider.updateWorkflow(id, { ...p, note: note || undefined });
      setNote('');
      bump();
      notify(en ? 'Saved to the local EpiWatch workflow record (eNotifikasi unchanged).' : 'Disimpan dalam rekod aliran kerja EpiWatch (eNotifikasi tidak diubah).');
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const yn = (v: boolean | null) => (v == null ? t('c.unknown') : v ? t('c.yes') : t('c.no'));
  const F = ({ k, label, children }: { k?: string; label: string; children: ReactNode }) => {
    const local = c && k ? c.local_fields.includes(k) : false;
    const origin = !k ? null : local ? 'L*' : SOURCE.has(k) ? 'S' : 'L';
    return (
      <div className="flex justify-between gap-3 border-b border-dashed border-slate-100 py-1.5 text-sm last:border-0 dark:border-slate-800">
        <span className="muted">{label}{origin && <sup className={cn('ml-1 rounded px-0.5 text-[9px] font-bold', origin === 'S' ? 'text-blue-600' : 'text-teal-700')} title={origin === 'S' ? t('c.source_field') : t('c.local_field')}>{origin}</sup>}</span>
        <span className="text-right font-medium">{children ?? <span className="muted">{t('c.na')}</span>}</span>
      </div>
    );
  };
  const Sec = ({ title, children }: { title: string; children: ReactNode }) => (
    <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
      <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-teal-800 dark:text-teal-300">{title}</div>
      {children}
    </div>
  );
  const v = (x: ReactNode) => (x === null || x === undefined || x === '' ? null : x);

  return (
    <Modal open={!!id} onClose={onClose} size="xl" title={c ? <span className="flex flex-wrap items-center gap-2"><span className="font-mono">{c.case_ref}</span> · {c.disease_name} <PriorityBadge p={c.priority} /></span> : t('c.loading')}>
      {loading && !c && <Loading />}
      {c && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <CategoryBadge c={c} />
            {c.overdue && <Badge tone="red">{t('status.overdue')}</Badge>}
            {c.outbreak_id && <Badge tone="purple">{c.outbreak_id}</Badge>}
            {c.probable_duplicate_of && <Badge tone="amber">{t('status.rejected_duplicate')}?</Badge>}
            <span className="text-xs muted">{t('c.elapsed')}: <Elapsed from={c.received_at} stop={c.first_action_at} /></span>
          </div>
          <p className="text-[11px] muted"><b className="text-blue-600">S</b> = {t('c.source_field')} · <b className="text-teal-700">L</b> = {t('c.local_field')} · <b className="text-teal-700">L*</b> = {en ? 'locally updated' : 'dikemas kini secara tempatan'}</p>
          <div className="grid gap-3 md:grid-cols-2">
            <Sec title={en ? 'Case identification' : 'Pengenalan kes'}>
              <F k="notification_id" label={en ? 'Notification ID' : 'ID notifikasi'}>{c.notification_id}</F>
              <F k="case_ref" label={en ? 'Pseudonymised ID' : 'ID kes (pseudonim)'}>{c.case_ref}</F>
              <F k="registration_no" label={en ? 'Registration no.' : 'No. pendaftaran'}>{v(c.registration_no)}</F>
              <F k="disease" label={t('c.disease')}>{c.disease_name}</F>
              <F k="case_classification" label={t('c.classification')}>{t(`class.${c.case_classification}`)}</F>
            </Sec>
            <Sec title={en ? 'Demographic' : 'Demografi'}>
              <F k="age" label={t('c.age')}>{c.age != null ? `${c.age} (${c.age_group})` : null}</F>
              <F k="sex" label={t('c.sex')}>{t(`sex.${c.sex}`)}</F>
              <F k="nationality" label={en ? 'Nationality' : 'Warganegara'}>{v(c.nationality)}</F>
            </Sec>
            <Sec title={en ? 'Clinical & epidemiological' : 'Klinikal & epidemiologi'}>
              <F k="onset_date" label={t('df.onset')}>{c.onset_date ? fmtDate(c.onset_date) : null}</F>
              <F k="diagnosis_date" label={t('df.diagnosis')}>{c.diagnosis_date ? fmtDate(c.diagnosis_date) : null}</F>
              <F k="notified_at" label={t('df.notification')}>{c.notified_at ? klDateTime(c.notified_at) : null}</F>
              <F k="received_at" label={t('df.receipt')}>{c.received_at ? klDateTime(c.received_at) : null}</F>
              <F k="facility" label={t('c.facility')}>{v(c.facility)}</F>
              <F k="lab_confirmed" label={en ? 'Laboratory confirmed' : 'Pengesahan makmal'}>{yn(c.lab_confirmed)}</F>
              <F k="admitted" label={en ? 'Admitted' : 'Dimasukkan wad'}>{yn(c.admitted)}</F>
              <F k="outcome" label={en ? 'Outcome' : 'Hasil'}>{v(c.outcome)}</F>
              <F label={en ? 'Late notification' : 'Notifikasi lewat'}>{c.late_notification == null ? <span className="muted">{en ? 'Not assessable' : 'Tidak boleh dinilai'}</span> : yn(c.late_notification)}</F>
            </Sec>
            <Sec title={en ? 'Operational' : 'Operasi'}>
              <F k="registration_status" label={en ? 'Registration' : 'Pendaftaran'}>{t(`reg.${c.registration_status}`)}{c.registered_at ? ` · ${klDateTime(c.registered_at)}` : ''}</F>
              <F k="investigation_status" label={en ? 'Investigation' : 'Siasatan'}>{t(`inv.${c.investigation_status}`)}</F>
              <F k="first_action_at" label={en ? 'First public health action' : 'Tindakan kesihatan awam pertama'}>{c.first_action_at ? klDateTime(c.first_action_at) : <span className="text-amber-600">{t(`act.${c.action_documentation}`)}</span>}</F>
              <F k="assigned_officer" label={t('c.officer')}>{v(c.assigned_officer)}</F>
              <F k="assigned_unit" label={t('c.unit')}>{v(c.assigned_unit)}</F>
              <F label={t('c.deadline')}>{c.action_deadline ? klDateTime(c.action_deadline) : <span className="muted">{t('c.no_deadline')}</span>}</F>
              <F k="investigation_completed_at" label={en ? 'Investigation completed' : 'Siasatan selesai'}>{c.investigation_completed_at ? klDateTime(c.investigation_completed_at) : null}</F>
              <F k="closed" label={en ? 'Case closed' : 'Kes ditutup'}>{c.closed ? `${t('c.yes')} · ${klDateTime(c.closed_at)}` : t('c.no')}</F>
              <F k="outbreak_id" label={en ? 'Outbreak ID' : 'ID wabak'}>{v(c.outbreak_id)}</F>
            </Sec>
            <Sec title={en ? 'Geographical' : 'Geografi'}>
              <F k="district" label={en ? 'District' : 'Daerah'}>{c.district}</F>
              <F k="mukim" label="Mukim">{v(c.mukim)}</F>
              <F k="locality" label={t('c.locality')}>{v(c.locality)}</F>
              <F k="premise_category" label={en ? 'Premise category' : 'Kategori premis'}>{v(c.premise_category)}</F>
              <F k="institution" label={en ? 'Institution' : 'Institusi'}>{v(c.institution)}</F>
              <F k="lat" label="Latitud / Longitud (WGS84)">{c.lat != null && c.lng != null ? `${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}` : null}</F>
              <F k="coord_source" label={en ? 'Coordinate source' : 'Sumber koordinat'}>{v(c.coord_source)}</F>
              <F k="geocode_confidence" label={en ? 'Match confidence' : 'Keyakinan padanan'}>{c.geocode_confidence != null ? `${Math.round(c.geocode_confidence * 100)}%` : null}</F>
              <F k="geocode_verified" label={en ? 'Verification' : 'Verifikasi'}>{c.geocode_verified ? t('c.verified') : t('c.pending_verification')}</F>
            </Sec>
            <Sec title={en ? 'Data quality' : 'Kualiti data'}>
              {c.dq_flags.length ? <ul className="space-y-1 text-sm">{c.dq_flags.map((f) => <li key={f} className="text-amber-700 dark:text-amber-400">• {DQ_LABELS[f]?.[en ? 1 : 0] ?? f}</li>)}</ul> : <div className="text-sm text-emerald-600">{en ? 'No issues flagged' : 'Tiada isu dikesan'}</div>}
            </Sec>
          </div>

          {can('edit_workflow') && <Workflow c={c} busy={busy} act={act} note={note} setNote={setNote} officers={officers.data ?? []} />}

          <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-teal-800 dark:text-teal-300">{en ? 'Local audit trail' : 'Jejak audit tempatan'}</div>
            {c.notes.length ? (
              <ol className="space-y-1.5 text-xs">
                {[...c.notes].reverse().map((n, i) => (
                  <li key={i} className="border-l-2 border-teal-600 pl-2">
                    <b>{klDateTime(n.at)}</b> — {n.by}: {n.action}{n.from || n.to ? ` (${n.from ?? '—'} → ${n.to ?? '—'})` : ''}{n.note ? ` — "${n.note}"` : ''}
                  </li>
                ))}
              </ol>
            ) : <div className="text-xs muted">{en ? 'No local changes recorded.' : 'Tiada perubahan tempatan direkodkan.'}</div>}
          </div>
        </div>
      )}
    </Modal>
  );
}

function Workflow({ c, busy, act, note, setNote, officers }: { c: CaseView; busy: boolean; act: (p: WorkflowPatch) => void; note: string; setNote: (s: string) => void; officers: string[] }) {
  const { t, lang } = useApp();
  const en = lang === 'en';
  return (
    <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-3 dark:border-teal-900 dark:bg-teal-950/20">
      <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-teal-800 dark:text-teal-300">{en ? 'Local workflow actions' : 'Tindakan aliran kerja tempatan'}</div>
      <Notice tone="grey" className="mb-2">{en ? 'Actions are recorded in EpiWatch only. The original eNotifikasi record is never modified.' : 'Tindakan direkodkan dalam EpiWatch sahaja. Rekod asal eNotifikasi tidak diubah.'}</Notice>
      <div className="flex flex-wrap gap-2">
        {c.registration_status === 'pending' && <Button size="sm" disabled={busy} onClick={() => act({ registration_status: 'registered' })}>{en ? 'Mark registered' : 'Tanda didaftar'}</Button>}
        {c.registration_status === 'registered' && c.investigation_status === 'not_started' && <Button size="sm" disabled={busy} onClick={() => act({ investigation_status: 'in_progress' })}>{en ? 'Start investigation' : 'Mula siasatan'}</Button>}
        {c.action_documentation !== 'documented' && <Button size="sm" variant="secondary" disabled={busy} onClick={() => act({ action: 'document_action' })}>{en ? 'Record public health action' : 'Rekod tindakan kesihatan awam'}</Button>}
        {c.action_documentation === 'no_documented' && <Button size="sm" variant="secondary" disabled={busy} onClick={() => act({ action: 'confirm_no_action' })}>{en ? 'Confirm no action taken' : 'Sahkan tiada tindakan diambil'}</Button>}
        {c.investigation_status === 'in_progress' && <Button size="sm" disabled={busy} onClick={() => act({ investigation_status: 'completed' })}>{en ? 'Complete investigation' : 'Siasatan selesai'}</Button>}
        {!c.closed && c.investigation_status === 'completed' && <Button size="sm" variant="navy" disabled={busy} onClick={() => act({ action: 'close' })}>{en ? 'Close case' : 'Tutup kes'}</Button>}
        {c.closed && <Button size="sm" variant="secondary" disabled={busy} onClick={() => act({ action: 'reopen' })}>{en ? 'Reopen' : 'Buka semula'}</Button>}
        {c.registration_status === 'pending' && <Button size="sm" variant="ghost" disabled={busy} onClick={() => act({ registration_status: 'referred' })}>{en ? 'Referred to other district' : 'Dirujuk ke daerah lain'}</Button>}
        {c.registration_status === 'pending' && <Button size="sm" variant="ghost" disabled={busy} onClick={() => act({ registration_status: 'duplicate' })}>{en ? 'Mark duplicate' : 'Tanda berganda'}</Button>}
        {c.lat != null && !c.geocode_verified && <Button size="sm" variant="ghost" disabled={busy} onClick={() => act({ geocode_verified: true })}>{en ? 'Verify coordinates' : 'Sahkan koordinat'}</Button>}
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
        <Select label={t('c.officer')} value={c.assigned_officer ?? ''} onChange={(e) => act({ assigned_officer: e.target.value || null })} options={[{ value: '', label: '—' }, ...officers.map((o) => ({ value: o, label: o }))]} />
      </div>
      <div className="mt-2 flex gap-2">
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={en ? 'Note (optional, no patient identifiers)' : 'Catatan (pilihan, tanpa pengenal pesakit)'} maxLength={500} />
        <Button size="md" variant="secondary" disabled={busy || !note.trim()} onClick={() => act({})}>{t('c.save')}</Button>
      </div>
    </div>
  );
}
