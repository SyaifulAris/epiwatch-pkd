import { useApp } from '../state/app';
import { CaseTable } from '../components/CaseTable';

export function TodayPage() {
  const { t, lang } = useApp();
  return <CaseTable preset={{ period: 'today' }} title={t('nav.today')} subtitle={lang === 'en' ? 'Notifications with a notification date of today (Asia/Kuala_Lumpur).' : 'Notifikasi dengan tarikh notifikasi hari ini (waktu Malaysia).'} />;
}
export function AllCasesPage() {
  const { t, lang } = useApp();
  return <CaseTable title={t('nav.cases')} subtitle={lang === 'en' ? 'Authorised case line listing. Click a case to view details and record local workflow actions.' : 'Senarai kes yang dibenarkan. Klik kes untuk butiran dan merekod tindakan aliran kerja tempatan.'} />;
}
export function PendingRegistrationPage() {
  const { t, lang } = useApp();
  return <CaseTable lockStatus preset={{ status: 'pending_registration', sort: 'longest' }} title={t('nav.pending_registration')} subtitle={lang === 'en' ? 'All notifications not yet registered, longest outstanding first.' : 'Semua notifikasi yang belum didaftarkan, tertunggak paling lama di atas.'} />;
}
export function NoActionPage() {
  const { t, lang } = useApp();
  return <CaseTable lockStatus preset={{ status: 'no_action', sort: 'priority' }} title={t('nav.no_action')} subtitle={lang === 'en' ? 'Open cases without a documented public health action. "No documented action" is not the same as "confirmed no action taken".' : 'Kes terbuka tanpa tindakan kesihatan awam didokumenkan. "Tiada tindakan direkodkan" berbeza daripada "disahkan tiada tindakan diambil".'} />;
}
export function OverduePage() {
  const { t, lang } = useApp();
  return <CaseTable lockStatus preset={{ status: 'overdue', sort: 'longest' }} title={t('nav.overdue')} subtitle={lang === 'en' ? 'Deadline of an active disease rule has passed without documented action.' : 'Tarikh akhir peraturan penyakit aktif telah lepas tanpa tindakan didokumenkan.'} />;
}
