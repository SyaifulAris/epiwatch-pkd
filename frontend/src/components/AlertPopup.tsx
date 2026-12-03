import { useNavigate } from 'react-router-dom';
import { Siren } from 'lucide-react';
import { useApp } from '../state/app';
import { Button, Modal, Notice } from './ui';
import { SeverityBadge } from './badges';
import { klDateTime } from '../lib/time';

export function AlertPopup() {
  const { popup, dismissPopup, t, lang } = useApp();
  const nav = useNavigate();
  if (!popup.length) return null;
  const en = lang === 'en';
  return (
    <Modal
      open
      size="lg"
      onClose={dismissPopup}
      title={<span className="flex items-center gap-2 text-red-700 dark:text-red-400"><Siren size={20} className="animate-pulse" /> {en ? 'POTENTIAL OUTBREAK DETECTED' : 'KEMUNGKINAN WABAK DIKESAN'}{popup.length > 1 ? ` (${popup.length})` : ''}</span>}
      footer={
        <>
          <Button variant="secondary" onClick={dismissPopup}>{t('c.close')}</Button>
          <Button onClick={() => { dismissPopup(); nav('/ews'); }}>{en ? 'Review in Early Warning System' : 'Semak dalam Early Warning System'}</Button>
        </>
      }
    >
      <div className="space-y-3">
        {popup.map((a) => (
          <div key={a.id} className="rounded-xl border border-red-200 bg-red-50/50 p-3 dark:border-red-900 dark:bg-red-950/20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold">{en ? 'Disease' : 'Penyakit'}: {a.disease_name}</div>
              <SeverityBadge s={a.severity} />
            </div>
            <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
              <div><dt className="inline muted">{en ? 'Locality' : 'Lokaliti'}: </dt><dd className="inline font-medium">{a.locality ?? (a.mukim ? `Mukim ${a.mukim}` : 'Daerah')}{a.mukim && a.locality ? `, ${a.mukim}` : ''}</dd></div>
              <div><dt className="inline muted">{en ? 'Linked cases' : 'Bilangan kes berkaitan'}: </dt><dd className="inline font-medium">{a.case_count}</dd></div>
              <div><dt className="inline muted">{en ? 'Time interval' : 'Tempoh'}: </dt><dd className="inline font-medium">{a.window_hours} {en ? 'hours' : 'jam'}</dd></div>
              <div><dt className="inline muted">{en ? 'Detected' : 'Dikesan'}: </dt><dd className="inline font-medium">{klDateTime(a.detected_at)} ({a.code})</dd></div>
              <div className="sm:col-span-2"><dt className="inline muted">{en ? 'Alert reason' : 'Sebab amaran'}: </dt><dd className="inline font-medium">{a.trigger}</dd></div>
              <div className="sm:col-span-2"><dt className="inline muted">Status: </dt><dd className="inline font-semibold text-amber-700 dark:text-amber-400">{en ? 'Pending epidemiological verification' : 'Menunggu verifikasi epidemiologi'}</dd></div>
            </dl>
            {a.recommended_actions.length > 0 && (
              <div className="mt-2">
                <div className="text-xs font-semibold">{t('c.recommended')}:</div>
                <ul className="ml-4 list-disc text-sm">{a.recommended_actions.map((r) => <li key={r}>{r}</li>)}</ul>
              </div>
            )}
            {a.demo_rule && <Notice tone="amber" className="mt-2">{en ? 'Demo rule — illustrative detection scenario, not an official outbreak definition.' : 'Peraturan demo — senario pengesanan ilustrasi, bukan definisi wabak rasmi.'}</Notice>}
          </div>
        ))}
        <p className="text-xs muted">{en ? 'This is a surveillance signal for verification, not an outbreak declaration. Only authorised public health personnel may confirm an outbreak.' : 'Ini isyarat surveilans untuk verifikasi, bukan pengisytiharan wabak. Hanya pegawai kesihatan awam yang diberi kuasa boleh mengesahkan wabak.'}</p>
      </div>
    </Modal>
  );
}
