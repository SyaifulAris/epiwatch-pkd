import type {
  AnalyticsQuery, AnalyticsResult, CaseView, CountItem, DataQualityResult, DelayStat, DiseaseRule,
  FacilityPerformance, FacilityRow, TimelinessSummary
} from '../lib/types';
import { DAY, HOUR, addDays, daysBetween, epiWeek, epiWeekRange, klDate, periodRange } from '../lib/time';
import { countBy, mean, median, pct, quantile, round, sortedEntries } from '../lib/utils';
import { AGE_GROUPS, DQ_LABELS, INCOMPLETE_FLAGS, isExcluded } from './derive';
import { caseDate } from './filter';

const CLASS_LABEL: Record<string, string> = { suspected: 'Disyaki', probable: 'Kemungkinan', clinical: 'Klinikal', epi_linked: 'Pautan epidemiologi', confirmed: 'Disahkan', other: 'Lain-lain', unknown: 'Tidak diketahui' };
const SEX_LABEL: Record<string, string> = { M: 'Lelaki', F: 'Perempuan', U: 'Tidak diketahui' };
const CAT_LABEL: Record<string, string> = {
  pending_registration: 'Belum daftar', pending_investigation: 'Belum disiasat', in_progress: 'Dalam siasatan', overdue: 'Tertunggak',
  completed: 'Selesai', closed: 'Ditutup', referred: 'Dirujuk', rejected_duplicate: 'Ditolak/berganda', unknown: 'Tidak diketahui'
};

const items = (m: Map<string, number>, label: (k: string) => string = (k) => k, limit?: number): CountItem[] =>
  sortedEntries(m, limit).map((e) => ({ key: e.key, label: label(e.key), count: e.count }));

export function inRange(cases: CaseView[], from: string, to: string, df: AnalyticsQuery['dateField']): CaseView[] {
  return cases.filter((c) => {
    const d = caseDate(c, df);
    return d != null && d >= from && d <= to;
  });
}

export function timeliness(cases: CaseView[], now: number): TimelinessSummary {
  const v = cases.filter((c) => !isExcluded(c));
  const delay = (key: string, label: string, unit: 'h' | 'd', f: (c: CaseView) => number | null): DelayStat => {
    const xs: number[] = [];
    let missing = 0;
    v.forEach((c) => {
      const x = f(c);
      if (x == null || !isFinite(x) || x < 0) missing++;
      else xs.push(x);
    });
    return { key, label, unit, median: round(median(xs), 1), p75: round(quantile(xs, 0.75), 1), n: xs.length, missing };
  };
  const ms = (s: string | null) => (s ? Date.parse(s) : null);
  const h = (a: number | null, b: number | null) => (a != null && b != null ? (b - a) / HOUR : null);
  const delays = [
    delay('diag_to_notif', 'Diagnosis → notifikasi', 'd', (c) => (c.diagnosis_date && c.notified_at ? daysBetween(c.diagnosis_date, klDate(c.notified_at)) : null)),
    delay('notif_to_receipt', 'Notifikasi → diterima PKD', 'h', (c) => h(ms(c.notified_at), ms(c.received_at))),
    delay('receipt_to_reg', 'Diterima → didaftar', 'h', (c) => h(ms(c.received_at), ms(c.registered_at))),
    delay('reg_to_action', 'Didaftar → siasatan/tindakan pertama', 'h', (c) => h(ms(c.registered_at), ms(c.first_action_at))),
    delay('receipt_to_action', 'Diterima → tindakan pertama', 'h', (c) => h(ms(c.received_at), ms(c.first_action_at)))
  ];
  let nOn = 0, nLate = 0, nNA = 0;
  v.forEach((c) => (c.late_notification === null ? nNA++ : c.late_notification ? nLate++ : nOn++));
  let rOn = 0, rLate = 0, rPend = 0, rNA = 0;
  v.forEach((c) => {
    if (!c.action_deadline) return void rNA++;
    const dl = Date.parse(c.action_deadline);
    const fa = ms(c.first_action_at);
    if (fa != null) fa <= dl ? rOn++ : rLate++;
    else if (now <= dl) rPend++;
    else rLate++;
  });
  return {
    delays,
    notification_on_time: { on_time: nOn, late: nLate, not_assessable: nNA, pct_on_time: round(pct(nOn, nOn + nLate), 1) },
    response_on_time: { on_time: rOn, late: rLate, pending_within: rPend, not_assessable: rNA, pct_on_time: round(pct(rOn, rOn + rLate), 1) },
    definitions: [
      'Kelewatan dikira hanya bagi rekod yang mempunyai kedua-dua cap masa; rekod tanpa cap masa dilaporkan sebagai "tidak boleh dinilai", bukan lewat.',
      'Notifikasi tepat masa: numerator = notifikasi dalam tempoh peraturan penyakit (dikira dari penghujung hari diagnosis); denominator = notifikasi yang boleh dinilai (peraturan aktif + tarikh diagnosis + masa notifikasi).',
      'Respons tepat masa: numerator = tindakan pertama sebelum tarikh akhir peraturan; denominator = kes dengan tarikh akhir yang sudah mempunyai tindakan atau telah melepasi tarikh akhir.'
    ]
  };
}

export function dataQuality(cases: CaseView[]): DataQualityResult {
  const W: Record<string, number> = {
    missing_notification_id: 3, missing_disease: 3, missing_notification_date: 3, missing_classification: 2, missing_onset: 2,
    inconsistent_dates: 2, missing_locality: 2, probable_duplicate: 2, missing_investigation_status: 1, invalid_coordinates: 1,
    outside_district: 1, low_confidence_geocode: 1, pending_geocode: 1, stale_source: 1
  };
  const n = cases.length;
  const components = Object.keys(W).map((key) => {
    const count = cases.filter((c) => c.dq_flags.includes(key)).length;
    return { key, label: DQ_LABELS[key][0], count, weight: W[key], pct: round(pct(count, n) ?? 0, 1) ?? 0 };
  });
  const wsum = Object.values(W).reduce((a, b) => a + b, 0);
  const penalty = n ? components.reduce((s, c) => s + c.weight * (c.count / n), 0) / wsum : 0;
  return {
    score: n ? round(100 * (1 - penalty), 1) : null,
    n,
    components,
    method: 'Skor = 100 × (1 − Σ(wᵢ × pᵢ) / Σwᵢ), pᵢ = perkadaran rekod dengan isu i, wᵢ = pemberat (3 = medan kritikal, 2 = penting, 1 = sokongan).',
    flagged: cases.filter((c) => c.dq_flags.length).slice(0, 200)
  };
}

export function buildAnalytics(
  all: CaseView[],
  q: AnalyticsQuery,
  today: string,
  rules: DiseaseRule[],
  population: Record<string, number> | null,
  now: number
): AnalyticsResult {
  const nameOf = (k: string) => rules.find((r) => r.code === k)?.name_ms ?? k;
  let base = all;
  if (q.disease) base = base.filter((c) => c.disease === q.disease);
  if (q.mukim) base = base.filter((c) => c.mukim === q.mukim);
  const r = periodRange(q.period, today, q.from, q.to);
  const cases = inRange(base, r.from, r.to, q.dateField);
  const span = daysBetween(r.from, r.to) + 1;
  const prev = inRange(base, addDays(r.from, -span), addDays(r.from, -1), q.dateField);
  const undated = base.filter((c) => caseDate(c, q.dateField) == null).length;

  const daily = countBy(base, (c) => caseDate(c, q.dateField));
  const series = [];
  const window: number[] = [];
  for (let i = 0; i < span && span <= 400; i++) {
    const d = addDays(r.from, i);
    const count = daily.get(d) ?? 0;
    window.push(count);
    if (window.length > 7) window.shift();
    const histBase: number[] = [];
    for (let y = 1; y <= 2; y++) for (let k = -14; k <= 14; k++) histBase.push(daily.get(addDays(d, -365 * y + k)) ?? 0);
    series.push({ date: d, count, rolling7: window.length === 7 ? round(mean(window), 2) : null, baseline: round(mean(histBase), 2) });
  }

  // Epidemic curve, stacked by the 5 most frequent diseases
  const top5 = sortedEntries(countBy(cases, (c) => c.disease), 5).map((e) => e.key);
  const bin: 'day' | 'week' = span > 62 ? 'week' : 'day';
  const binOf = (d: string) => (bin === 'day' ? d : (() => { const w = epiWeek(d); return `ME${w.week}/${String(w.year).slice(2)}`; })());
  const curve = new Map<string, Record<string, number>>();
  for (let i = 0; i < span; i++) {
    const b = binOf(addDays(r.from, i));
    if (!curve.has(b)) curve.set(b, {});
  }
  cases.forEach((c) => {
    const d = caseDate(c, q.dateField)!;
    const row = curve.get(binOf(d))!;
    const key = top5.includes(c.disease) ? c.disease : 'OTHERS';
    row[key] = (row[key] ?? 0) + 1;
  });
  const epicurve = [...curve.entries()].map(([b, row]) => ({ bin: b, ...row }));
  const epicurve_keys = [...top5.map((k) => ({ key: k, label: nameOf(k) })), { key: 'OTHERS', label: 'Lain-lain' }];

  // Last 12 epi weeks vs same epi week last year
  const weekly = [];
  const cw = epiWeek(r.to);
  for (let i = 11; i >= 0; i--) {
    const w = epiWeek(addDays(cw.start, -7 * i));
    const cnt = inRange(base, w.start, w.end, q.dateField).length;
    const lyWeek = Math.min(w.week, 52);
    const ly = epiWeekRange(w.year - 1, lyWeek);
    const hasHistory = base.some((c) => { const d = caseDate(c, q.dateField); return d != null && d <= ly.end; });
    weekly.push({ label: `ME${w.week}`, count: cnt, last_year: hasHistory ? inRange(base, ly.start, ly.end, q.dateField).length : null });
  }

  const ageMap = countBy(cases, (c) => c.age_group);
  const by_age = AGE_GROUPS.map((g) => ({ key: g, label: g === 'TD' ? 'Tidak diketahui' : g, count: ageMap.get(g) ?? 0 }));

  let incidence: AnalyticsResult['incidence'] = {
    available: false,
    rows: [],
    note: 'Kadar insiden tidak dikira: denominator populasi rasmi mengikut mukim belum dikonfigurasi. Masukkan anggaran populasi rasmi (DOSM) dalam tetapan backend.'
  };
  if (population && Object.keys(population).length) {
    const m = countBy(cases, (c) => c.mukim);
    incidence = {
      available: true,
      note: 'Kadar per 100,000 populasi bagi tempoh dipilih (denominator: populasi mukim yang dikonfigurasi).',
      rows: Object.entries(population).map(([k, p]) => ({ key: k, cases: m.get(k) ?? 0, population: p, rate: round(((m.get(k) ?? 0) / p) * 1e5, 1) ?? 0 }))
    };
  }

  const prevN = prev.length;
  return {
    range: r,
    date_field: q.dateField,
    total: cases.length,
    previous_total: prevN,
    pct_change: prevN > 0 ? round(((cases.length - prevN) / prevN) * 100, 1) : null,
    pct_change_note: prevN === 0 ? 'Tempoh sebelumnya 0 kes — peratus perubahan tidak dikira.' : null,
    undated,
    series,
    epicurve,
    epicurve_keys,
    epicurve_bin: bin,
    weekly,
    top_diseases: items(countBy(cases, (c) => c.disease), nameOf, 10),
    by_age,
    by_sex: items(countBy(cases, (c) => c.sex), (k) => SEX_LABEL[k] ?? k),
    by_mukim: items(countBy(cases, (c) => c.mukim)),
    by_locality: items(countBy(cases, (c) => c.locality), (k) => k, 15),
    by_facility: items(countBy(cases, (c) => c.facility), (k) => k, 15),
    by_classification: items(countBy(cases, (c) => c.case_classification), (k) => CLASS_LABEL[k] ?? k),
    by_status: items(countBy(cases, (c) => c.category), (k) => CAT_LABEL[k] ?? k),
    timeliness: timeliness(cases, now),
    incidence,
    baseline: {
      method: 'Baseline sejarah = purata harian ±14 hari di sekitar tarikh yang sama bagi 2 tahun sebelumnya. Purata bergerak 7 hari.',
      note: q.dateField === 'onset'
        ? 'Lengkung berdasarkan tarikh onset. Hari-hari terkini mungkin kurang dilaporkan (kelewatan notifikasi).'
        : 'Trend berdasarkan tarikh notifikasi/pentadbiran — BUKAN insiden mengikut onset. Gunakan "Tarikh onset" untuk lengkung epidemik.'
    }
  };
}

export function facilityPerformance(all: CaseView[], q: AnalyticsQuery, today: string, now: number): FacilityPerformance {
  const r = periodRange(q.period, today, q.from, q.to);
  const cases = inRange(all, r.from, r.to, 'notification');
  const byF = new Map<string, CaseView[]>();
  cases.forEach((c) => {
    const k = c.facility ?? 'Tidak diketahui';
    byF.set(k, [...(byF.get(k) ?? []), c]);
  });
  const rows: FacilityRow[] = [...byF.entries()].map(([facility, cs]) => {
    const on = cs.filter((c) => c.late_notification === false).length;
    const late = cs.filter((c) => c.late_notification === true).length;
    const d1 = cs.filter((c) => c.diagnosis_date && c.notified_at).map((c) => daysBetween(c.diagnosis_date!, klDate(c.notified_at!)));
    const d2 = cs.filter((c) => c.notified_at && c.received_at).map((c) => (Date.parse(c.received_at!) - Date.parse(c.notified_at!)) / HOUR);
    return {
      facility,
      facility_type: cs[0].facility_type,
      notifications: cs.length,
      assessable: on + late,
      on_time: on,
      late,
      pct_on_time: round(pct(on, on + late), 1),
      median_diag_to_notif_d: round(median(d1), 1),
      median_notif_to_receipt_h: round(median(d2), 1),
      incomplete: cs.filter((c) => c.dq_flags.some((f) => INCOMPLETE_FLAGS.has(f))).length,
      duplicates: cs.filter((c) => c.probable_duplicate_of || c.registration_status === 'duplicate').length
    };
  }).sort((a, b) => b.notifications - a.notifications);

  const trend = [];
  const cw = epiWeek(r.to);
  for (let i = 7; i >= 0; i--) {
    const w = epiWeek(addDays(cw.start, -7 * i));
    const cs = inRange(all, w.start, w.end, 'notification');
    const on = cs.filter((c) => c.late_notification === false).length;
    const late = cs.filter((c) => c.late_notification === true).length;
    const complete = cs.filter((c) => !c.dq_flags.some((f) => INCOMPLETE_FLAGS.has(f))).length;
    trend.push({ label: `ME${w.week}`, pct_on_time: round(pct(on, on + late), 1), pct_complete: round(pct(complete, cs.length), 1) });
  }
  return {
    range: r,
    rows,
    trend,
    timeliness: timeliness(cases, now),
    definitions: [
      '% tepat masa = notifikasi dalam tempoh ÷ notifikasi yang boleh dinilai (bukan jumlah notifikasi). Tempoh mengikut peraturan penyakit yang AKTIF sahaja.',
      'Notifikasi tanpa tarikh diagnosis atau tanpa peraturan aktif TIDAK diklasifikasikan sebagai lewat.',
      'Tidak lengkap = sekurang-kurangnya satu medan kritikal tiada (ID, penyakit, klasifikasi, onset, tarikh notifikasi, lokaliti, status siasatan).'
    ]
  };
}

export const ONE_DAY = DAY;
