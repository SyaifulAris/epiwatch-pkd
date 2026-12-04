import type { DiseaseRule, Priority } from '../lib/types';

/* Disease rule TEMPLATES.
 * IMPORTANT: no official MOH outbreak threshold or mandatory deadline is asserted here.
 * - Production: every rule ships as status "draft" + "pending_verification" and stays inactive until the
 *   District Epidemiologist enters the verified guideline values and approves it.
 * - Demo mode: the same rules are activated with clearly-labelled DEMO parameters so the workflow can be shown.
 */
const OFF = { enabled: false, min_cases: 2, window_days: 7, group_by: 'locality' as const, radius_m: 500, require_linkage: true };
const NOSTAT = { enabled: false, method: 'poisson' as const, threshold: 0.005, min_cases: 3, level: 'district' as const };
const GENERIC = ['Verifikasi klasifikasi kes dan maklumat notifikasi.', 'Nilai pautan epidemiologi antara kes.', 'Jalankan siasatan awal mengikut garis panduan penyakit.', 'Laksanakan langkah kawalan khusus penyakit selepas verifikasi.'];

function R(code: string, name_ms: string, name_en: string, short: string, priority: Priority, o: Partial<DiseaseRule> = {}): DiseaseRule {
  return {
    code, name_ms, name_en, short, priority,
    status: 'draft',
    verification: 'pending_verification',
    demo_only: true,
    case_definition: 'Rujuk "Case Definitions for Infectious Diseases in Malaysia" (edisi semasa KKM). Masukkan teks definisi kes rasmi selepas semakan Pakar Epidemiologi Daerah.',
    notification_deadline_hours: null,
    investigation_deadline_hours: null,
    single_case_alert: false,
    cluster: { ...OFF },
    statistical: { ...NOSTAT },
    outbreak_verification: 'Pengesahan wabak hanya oleh Pakar Epidemiologi Daerah selepas verifikasi klasifikasi kes, pautan epidemiologi dan siasatan awal, mengikut garis panduan KKM yang berkuat kuasa.',
    recommended_actions: GENERIC,
    guideline_title: 'Case Definitions for Infectious Diseases in Malaysia; Akta Pencegahan dan Pengawalan Penyakit Berjangkit 1988 (Akta 342)',
    guideline_edition: 'Belum disahkan',
    effective_date: null,
    reference_url: '',
    approved_by: null,
    approved_at: null,
    updated_at: null,
    ...o
  };
}

// Demo parameters (NOT official): deadlines in hours, cluster/statistical settings for demonstration only.
export function ruleTemplates(): DiseaseRule[] {
  return [
    R('DENGUE', 'Demam Denggi', 'Dengue fever', 'Denggi', 'high', {
      notification_deadline_hours: 24, investigation_deadline_hours: 24,
      statistical: { enabled: true, method: 'poisson', threshold: 0.005, min_cases: 5, level: 'mukim' },
      outbreak_verification: 'Lokaliti wabak denggi diurus melalui sistem eDengue mengikut garis panduan KKM semasa. Kluster lokaliti di sini adalah isyarat sokongan sahaja.',
      recommended_actions: ['Sahkan klasifikasi kes dan keputusan makmal.', 'Semak status lokaliti dalam sistem eDengue.', 'Selaraskan aktiviti kawalan vektor mengikut garis panduan semasa.', 'Pantau kes baharu di lokaliti/mukim terlibat.']
    }),
    R('HFMD', 'Penyakit Tangan, Kaki dan Mulut', 'Hand, foot and mouth disease', 'HFMD', 'high', {
      notification_deadline_hours: 24, investigation_deadline_hours: 24,
      cluster: { enabled: true, min_cases: 3, window_days: 2, group_by: 'institution', radius_m: 500, require_linkage: true },
      recommended_actions: ['Verifikasi klasifikasi kes.', 'Nilai pautan epidemiologi (institusi/taska).', 'Jalankan siasatan awal di premis.', 'Semak keperluan penghantaran RAT.', 'Laksanakan ACD jika perlu.', 'Laksanakan langkah kawalan khusus penyakit selepas verifikasi.']
    }),
    R('FOOD_POISONING', 'Keracunan Makanan', 'Food poisoning', 'KRM', 'high', {
      notification_deadline_hours: 24, investigation_deadline_hours: 24,
      cluster: { enabled: true, min_cases: 2, window_days: 2, group_by: 'institution', radius_m: 500, require_linkage: true },
      recommended_actions: ['Verifikasi kes dan sejarah pendedahan makanan.', 'Siasat premis makanan bersama Unit Keselamatan Makanan.', 'Ambil sampel mengikut SOP.', 'Semak keperluan penghantaran RAT.']
    }),
    R('TB', 'Tuberkulosis', 'Tuberculosis', 'Tibi', 'medium', {
      notification_deadline_hours: 168, investigation_deadline_hours: 168,
      recommended_actions: ['Sahkan diagnosis dan pendaftaran rawatan.', 'Jalankan saringan kontak rapat.', 'Pastikan DOTS dimulakan.']
    }),
    R('MEASLES', 'Campak (Measles)', 'Measles', 'Campak', 'critical', {
      notification_deadline_hours: 24, investigation_deadline_hours: 24, single_case_alert: true,
      recommended_actions: ['Verifikasi segera klasifikasi kes.', 'Ambil spesimen makmal mengikut garis panduan.', 'Kesan kontak dan semak status imunisasi.', 'Laksanakan langkah kawalan khusus selepas verifikasi.']
    }),
    R('PERTUSSIS', 'Pertusis', 'Pertussis', 'Pertusis', 'high', {
      notification_deadline_hours: 24, investigation_deadline_hours: 48,
      cluster: { enabled: true, min_cases: 2, window_days: 21, group_by: 'locality', radius_m: 500, require_linkage: true }
    }),
    R('LEPTO', 'Leptospirosis', 'Leptospirosis', 'Lepto', 'high', {
      notification_deadline_hours: 168, investigation_deadline_hours: 48,
      cluster: { enabled: true, min_cases: 2, window_days: 14, group_by: 'radius', radius_m: 1000, require_linkage: true },
      recommended_actions: ['Sahkan keputusan makmal.', 'Kenal pasti sumber pendedahan bersama (rekreasi air, tempat kerja).', 'Siasatan persekitaran di lokasi pendedahan.']
    }),
    R('MALARIA', 'Malaria', 'Malaria', 'Malaria', 'high', { notification_deadline_hours: 24, investigation_deadline_hours: 24, single_case_alert: true }),
    R('CHOLERA', 'Kolera', 'Cholera', 'Kolera', 'critical', { notification_deadline_hours: 24, investigation_deadline_hours: 24, single_case_alert: true }),
    R('TYPHOID', 'Demam Kepialu / Tifoid', 'Typhoid', 'Tifoid', 'high', {
      notification_deadline_hours: 24, investigation_deadline_hours: 48,
      cluster: { enabled: true, min_cases: 2, window_days: 30, group_by: 'locality', radius_m: 500, require_linkage: true }
    }),
    R('DIPHTHERIA', 'Difteria', 'Diphtheria', 'Difteria', 'critical', { notification_deadline_hours: 24, investigation_deadline_hours: 24, single_case_alert: true }),
    R('RABIES', 'Rabies', 'Rabies', 'Rabies', 'critical', { notification_deadline_hours: 24, investigation_deadline_hours: 24, single_case_alert: true }),
    R('HEPA', 'Hepatitis A', 'Hepatitis A', 'Hep A', 'medium', {
      notification_deadline_hours: 168, investigation_deadline_hours: 72,
      cluster: { enabled: true, min_cases: 2, window_days: 30, group_by: 'locality', radius_m: 500, require_linkage: true }
    }),
    R('MENINGO', 'Jangkitan Meningokokal', 'Meningococcal disease', 'Meningokokal', 'critical', { notification_deadline_hours: 24, investigation_deadline_hours: 24, single_case_alert: true }),
    R('AFP', 'Acute Flaccid Paralysis (AFP)', 'Acute flaccid paralysis', 'AFP', 'critical', { notification_deadline_hours: 24, investigation_deadline_hours: 48, single_case_alert: true }),
    R('ILI_CLUSTER', 'Kluster ILI / Influenza', 'Influenza-like illness cluster', 'ILI', 'medium', {
      notification_deadline_hours: 24, investigation_deadline_hours: 48,
      cluster: { enabled: true, min_cases: 3, window_days: 3, group_by: 'institution', radius_m: 500, require_linkage: true }
    }),
    // Other notifiable diseases as eNotifikasi names them: templates only (no deadlines or thresholds until verified).
    R('VIRAL_HEPATITIS', 'Hepatitis Virus (B, C & lain-lain)', 'Viral hepatitis (B, C & other)', 'Hep B/C', 'medium'),
    R('COVID19', 'COVID-19', 'COVID-19', 'COVID-19', 'medium'),
    R('HIV', 'HIV/AIDS', 'HIV/AIDS', 'HIV', 'medium'),
    R('GONORRHOEA', 'Gonorea', 'Gonorrhoea', 'Gonorea', 'low'),
    R('SYPHILIS', 'Sifilis', 'Syphilis', 'Sifilis', 'medium'),
    R('CHANCROID', 'Chancroid', 'Chancroid', 'Chancroid', 'low'),
    R('DYSENTERY', 'Disentri', 'Dysentery', 'Disentri', 'medium'),
    R('LEPROSY', 'Kusta', 'Leprosy', 'Kusta', 'medium'),
    R('TYPHUS', 'Tifus', 'Typhus', 'Tifus', 'medium'),
    R('CHIKUNGUNYA', 'Chikungunya', 'Chikungunya', 'Chikungunya', 'medium'),
    R('AVIAN_INFLUENZA', 'Influenza Avian', 'Avian influenza', 'Avian Flu', 'critical', { single_case_alert: true }),
    R('MERS_COV', 'MERS-CoV', 'MERS-CoV', 'MERS', 'critical', { single_case_alert: true }),
    R('OTHER', 'Penyakit berjangkit lain', 'Other notifiable disease', 'Lain-lain', 'low')
  ];
}

export function demoRules(): DiseaseRule[] {
  return ruleTemplates().map((r) => ({ ...r, status: 'active', approved_by: 'DEMO (bukan kelulusan rasmi)', approved_at: null }));
}
