import type { Alert, CaseView, DailyReport, DiseaseRule, WeeklyReport } from '../lib/types';
import { addDays, dayName, epiWeek, epiWeekRange, fmtDate, klDate, klDateTime, klHourLabel, week1Start } from '../lib/time';
import { countBy, round, sortedEntries } from '../lib/utils';
import { matchStatus } from './filter';
import { isExcluded } from './derive';

export interface ReportCtx {
  date: string;
  now: number;
  syncAt: number | null;
  stale: boolean;
  staleReason: string | null;
  rules: DiseaseRule[];
  dqScore: number | null;
  demo: boolean;
  reconciledLateNight?: number | null;
}

const SEV_MS: Record<string, string> = { critical: 'Kritikal', high: 'Tinggi', moderate: 'Sederhana', information: 'Maklumat' };
const AST_MS: Record<string, string> = {
  new: 'Baharu — menunggu verifikasi epidemiologi', acknowledged: 'Diakui — menunggu verifikasi', under_verification: 'Dalam verifikasi',
  confirmed: 'Wabak disahkan oleh pegawai', dismissed: 'Ditolak', resolved: 'Diselesaikan'
};
const ACTIVE = new Set(['new', 'acknowledged', 'under_verification', 'confirmed']);
const nd = (c: CaseView) => (c.notified_at ? klDate(c.notified_at) : null);
const pctChange = (a: number, b: number) => (b > 0 ? `${a - b >= 0 ? '+' : ''}${a - b} kes (${a - b >= 0 ? '+' : ''}${round(((a - b) / b) * 100, 1)}%)` : `${a - b >= 0 ? '+' : ''}${a - b} kes (peratus tidak dikira kerana tempoh perbandingan 0 kes)`);

function statusOf(arr: CaseView[]) {
  return {
    pendingReg: arr.filter((c) => matchStatus(c, 'pending_registration')).length,
    pendingInv: arr.filter((c) => matchStatus(c, 'pending_investigation')).length,
    noAction: arr.filter((c) => matchStatus(c, 'no_action')).length,
    overdue: arr.filter((c) => matchStatus(c, 'overdue')).length,
    done: arr.filter((c) => matchStatus(c, 'completed')).length
  };
}

export function buildDailyReport(cases: CaseView[], alerts: Alert[], ctx: ReportCtx): DailyReport {
  const rules = ctx.rules;
  const nameOf = (k: string) => rules.find((r) => r.code === k)?.name_ms ?? k;
  const shortOf = (k: string) => rules.find((r) => r.code === k)?.short ?? k;
  const today = ctx.date;
  const yest = addDays(today, -1);
  const w = epiWeek(today);
  const ytdStart = week1Start(w.year);
  const valid = cases.filter((c) => c.registration_status !== 'duplicate');
  const todays = valid.filter((c) => nd(c) === today);
  const yests = valid.filter((c) => nd(c) === yest);
  const week = valid.filter((c) => { const d = nd(c); return d != null && d >= w.start && d <= today; });
  const ytd = valid.filter((c) => { const d = nd(c); return d != null && d >= ytdStart && d <= today; });
  const newSince = cases.filter((c) => c.new_since_sync).length;
  const slot = ctx.syncAt ? klHourLabel(ctx.syncAt) : null;
  const provisional = slot === '2330H';

  const codes = new Set([...todays, ...yests, ...week].map((c) => c.disease));
  const cnt = (arr: CaseView[], k: string) => arr.filter((c) => c.disease === k).length;
  const table = [...codes]
    .map((k) => ({ disease: nameOf(k), code: k, today: cnt(todays, k), yesterday: cnt(yests, k), week: cnt(week, k), ytd: cnt(ytd, k) }))
    .sort((a, b) => b.today - a.today || b.week - a.week);
  const topToday = table[0] && table[0].today > 0 ? `${table[0].disease} (${table[0].today} kes)` : 'Tiada notifikasi hari ini';

  const sT = statusOf(todays);
  const backlog = cases.filter((c) => { const d = nd(c); return d != null && d < today && d >= addDays(today, -30); });
  const sB = statusOf(backlog);

  const last7 = valid.filter((c) => { const d = nd(c); return d != null && d > addDays(today, -7) && d <= today; });
  const prev7 = valid.filter((c) => { const d = nd(c); return d != null && d > addDays(today, -14) && d <= addDays(today, -7); });
  const topMukim = sortedEntries(countBy(week, (c) => c.mukim), 3).map((e) => `${e.key} (${e.count})`).join(', ') || 'Tiada';
  const topLoc = sortedEntries(countBy(week.filter((c) => c.locality), (c) => c.locality), 3).map((e) => `${e.key} (${e.count})`).join(', ') || 'Tiada';
  const topAge = sortedEntries(countBy(week, (c) => c.age_group), 3).map((e) => `${e.key === 'TD' ? 'tidak diketahui' : e.key + ' tahun'} (${e.count})`).join(', ') || 'Tiada';
  const sex = countBy(week, (c) => c.sex);
  const active = alerts.filter((a) => ACTIVE.has(a.status));
  const statAlerts = active.filter((a) => a.method === 'statistical');
  const recent72 = valid.filter((c) => c.received_at && ctx.now - Date.parse(c.received_at) <= 72 * 3600_000 && c.priority === 'critical' && !isExcluded(c));
  const incompleteOnset = cases.filter((c) => c.dq_flags.includes('missing_onset') && nd(c) && nd(c)! > addDays(today, -30)).length;
  const noLoc = cases.filter((c) => c.dq_flags.includes('missing_locality') && nd(c) && nd(c)! > addDays(today, -30)).length;
  const noGeo = cases.filter((c) => (c.dq_flags.includes('pending_geocode') || c.dq_flags.includes('low_confidence_geocode')) && nd(c) && nd(c)! > addDays(today, -30)).length;

  const recs: string[] = [];
  active.filter((a) => a.status !== 'confirmed').forEach((a) => recs.push(`${a.disease_name}${a.locality ? ` (${a.locality})` : a.mukim ? ` (Mukim ${a.mukim})` : ''}: ${a.recommended_actions.slice(0, 3).join('; ') || 'Verifikasi kes dan pautan epidemiologi.'}`));
  active.filter((a) => a.status === 'confirmed').forEach((a) => recs.push(`Wabak ${a.outbreak_id ?? a.code} (${a.disease_name}): teruskan langkah kawalan dan pemantauan kes baharu.`));
  if (sT.pendingReg + sB.pendingReg) recs.push(`Daftarkan ${sT.pendingReg + sB.pendingReg} kes yang belum didaftarkan (hari ini ${sT.pendingReg}; tunggakan ${sB.pendingReg}).`);
  if (sT.overdue + sB.overdue) recs.push(`Semak segera ${sT.overdue + sB.overdue} kes yang melebihi tempoh tindakan.`);
  if (incompleteOnset + noLoc) recs.push(`Lengkapkan maklumat yang tiada (onset: ${incompleteOnset}, lokaliti: ${noLoc}) bersama fasiliti pemberi notifikasi.`);
  if (!recs.length) recs.push('Teruskan pemantauan rutin.');

  const head = [
    'LAPORAN HARIAN SURVELAN PENYAKIT BERJANGKIT',
    'PKD: Segamat',
    `Tarikh: ${fmtDate(today)} (${dayName(today)})`,
    `Minggu Epidemiologi: ME ${w.week}/${w.year} (${fmtDate(w.start)} – ${fmtDate(w.end)})`,
    `Masa kemas kini: ${slot ?? 'Tiada synchronisation berjaya'}${provisional ? ' — LAPORAN SEMENTARA AKHIR HARI (notifikasi 2330H–2400H akan direkonsiliasi pada sync 0800H esok)' : ''}`,
    ...(ctx.demo ? ['[MOD DEMO — DATA SINTETIK, BUKAN PESAKIT SEBENAR]'] : []),
    ...(ctx.stale ? [`[AMARAN: DATA LAPUK — ${ctx.staleReason ?? 'synchronisation terakhir gagal'}. Angka di bawah mungkin tidak lengkap.]`] : [])
  ];
  const lines: string[] = [...head, ''];
  lines.push('1. RINGKASAN NOTIFIKASI');
  lines.push(`• Jumlah notifikasi hari ini: ${todays.length} kes`);
  lines.push(`• Notifikasi baharu sejak kemas kini terakhir: ${newSince} kes`);
  lines.push(`• Perbandingan dengan semalam (${yests.length} kes): ${pctChange(todays.length, yests.length)}`);
  lines.push(`• Penyakit dengan notifikasi tertinggi: ${topToday}`);
  if (ctx.reconciledLateNight) lines.push(`• Rekonsiliasi: ${ctx.reconciledLateNight} notifikasi 2330H–2400H semalam dimasukkan pada sync 0800H.`);
  lines.push('', '2. PECAHAN NOTIFIKASI MENGIKUT PENYAKIT', 'Penyakit | Hari ini | Semalam | ME semasa | Kumulatif tahun');
  if (table.length) table.forEach((r) => lines.push(`${r.disease} | ${r.today} | ${r.yesterday} | ${r.week} | ${r.ytd}`));
  else lines.push('Tiada notifikasi dalam tempoh ini.');
  lines.push('', '3. STATUS PENDAFTARAN DAN TINDAKAN (notifikasi hari ini)');
  lines.push(`• Kes belum didaftarkan: ${sT.pendingReg}`);
  lines.push(`• Kes belum disiasat: ${sT.pendingInv}`);
  lines.push(`• Kes tanpa tindakan direkodkan: ${sT.noAction}`);
  lines.push(`• Kes melebihi tempoh tindakan: ${sT.overdue}`);
  lines.push(`• Kes selesai tindakan: ${sT.done}`);
  lines.push(`• Tunggakan 30 hari sebelumnya: belum daftar ${sB.pendingReg}, tanpa tindakan ${sB.noAction}, melebihi tempoh ${sB.overdue}`);
  lines.push('  (Nota: "tanpa tindakan" merangkumi kes melebihi tempoh; kategori boleh bertindih.)');
  lines.push('', '4. ANALISIS EPIDEMIOLOGI');
  lines.push(`• Masa: ${last7.length} notifikasi dalam 7 hari terakhir berbanding ${prev7.length} dalam 7 hari sebelumnya — ${pctChange(last7.length, prev7.length)}. (Berdasarkan tarikh notifikasi, bukan onset.)`);
  lines.push(`• Tempat (ME semasa): mukim tertinggi — ${topMukim}; lokaliti tertinggi — ${topLoc}.`);
  lines.push(`• Individu (ME semasa): kumpulan umur tertinggi — ${topAge}; lelaki ${sex.get('M') ?? 0}, perempuan ${sex.get('F') ?? 0}, tidak diketahui ${sex.get('U') ?? 0}.`);
  lines.push(`• Perubahan berbanding baseline: ${statAlerts.length ? statAlerts.map((a) => a.trigger).join('; ') : 'tiada isyarat statistik melebihi baseline.'}`);
  lines.push(`• Memerlukan perhatian: ${active.length ? active.map((a) => `${a.disease_name}${a.locality ? ' – ' + a.locality : a.mukim ? ' – ' + a.mukim : ''}`).join('; ') : 'tiada.'}`);
  lines.push('', '5. AMARAN AWAL WABAK ATAU KLUSTER');
  if (active.length) active.forEach((a, i) => lines.push(`${i + 1}) [${SEV_MS[a.severity]}] ${a.disease_name} — ${a.locality ?? (a.mukim ? 'Mukim ' + a.mukim : 'Daerah')}: ${a.case_count} kes. Sebab: ${a.trigger}. Status: ${AST_MS[a.status]}.`));
  else lines.push('Tiada amaran aktif.');
  lines.push('', '6. KES ATAU KEJADIAN BERKEPENTINGAN');
  if (recent72.length) recent72.forEach((c) => lines.push(`• ${c.disease_name} (${c.case_classification}) — ${c.case_ref}, ${c.mukim ?? 'mukim tidak diketahui'}, dinotifikasi ${klDateTime(c.notified_at)}.`));
  else lines.push('Tiada kes penyakit keutamaan kritikal dalam 72 jam terakhir.');
  lines.push('', '7. CADANGAN TINDAKAN');
  recs.forEach((r) => lines.push(`• ${r}`));
  lines.push('  (Cadangan dijana daripada peraturan penyakit yang dikonfigurasi; tindakan kawalan khusus hanya selepas verifikasi.)');
  lines.push('', '8. STATUS DATA');
  lines.push(`• Masa synchronisation terakhir: ${ctx.syncAt ? klDateTime(ctx.syncAt) : 'Tiada'}`);
  lines.push(`• Kelengkapan data (skor 30 hari): ${ctx.dqScore != null ? ctx.dqScore + '%' : 'Tidak tersedia'}`);
  lines.push(`• Maklumat belum tersedia (30 hari): onset ${incompleteOnset} kes; lokaliti ${noLoc} kes; geokod belum/perlu disahkan ${noGeo} kes.`);
  lines.push(`• Isu teknikal: ${ctx.stale ? ctx.staleReason ?? 'synchronisation gagal' : 'Tiada'}`);
  lines.push('', '9. KESIMPULAN');
  const urgent = active.filter((a) => a.status === 'new' || a.severity === 'critical').length;
  lines.push(
    `${todays.length} notifikasi diterima hari ini. ${urgent ? `${urgent} amaran memerlukan semakan segera. ` : 'Tiada amaran baharu memerlukan semakan segera. '}` +
      `${sT.overdue + sB.overdue ? `${sT.overdue + sB.overdue} kes melebihi tempoh tindakan perlu disemak. ` : ''}` +
      'Amaran awal ialah isyarat surveilans dan bukan pengisytiharan wabak; pengesahan oleh pegawai epidemiologi diperlukan.'
  );
  lines.push('', `Dijana: ${klDateTime(ctx.now)} oleh EpiWatch PKD (deterministik daripada rekod pangkalan data).`);

  // WhatsApp summary — aggregated only, no patient identifiers.
  const wa: string[] = [];
  wa.push('*LAPORAN HARIAN SURVELAN PKD SEGAMAT*');
  if (ctx.demo) wa.push('_(DEMO — data sintetik)_');
  wa.push('', `Tarikh: ${fmtDate(today)}`, `ME: ${w.week}/${w.year}`, `Kemas kini: ${slot ?? '-'}${provisional ? ' (sementara)' : ''}`);
  wa.push('', '*1. NOTIFIKASI HARI INI*', `Jumlah: ${todays.length} kes`, '');
  const top = table.filter((r) => r.today > 0);
  top.slice(0, 6).forEach((r) => wa.push(`- ${shortOf(r.code)}: ${r.today}`));
  const restN = top.slice(6).reduce((s, r) => s + r.today, 0);
  if (restN) wa.push(`- Lain-lain: ${restN}`);
  wa.push('', '*2. STATUS TINDAKAN*', `- Belum daftar: ${sT.pendingReg}`, `- Belum diambil tindakan: ${sT.noAction}`, `- Tindakan melebihi tempoh: ${sT.overdue}`, `- Selesai tindakan: ${sT.done}`);
  if (sB.pendingReg + sB.overdue) wa.push(`- Tunggakan sebelum ini: ${sB.pendingReg} belum daftar, ${sB.overdue} melebihi tempoh`);
  wa.push('', '*3. AMARAN AWAL WABAK*');
  if (active.length) active.forEach((a) => wa.push(`- ${a.status === 'confirmed' ? 'Wabak disahkan' : '1 amaran'} ${a.method === 'statistical' ? 'peningkatan kes' : 'kemungkinan kluster'} ${shortOf(a.disease)}${a.mukim ? ` (${a.mukim})` : ''}`));
  else wa.push('- Tiada amaran aktif');
  wa.push('', '*4. TINDAKAN SUSULAN*', '- Verifikasi kes dan lokaliti terlibat.', '- Semak kes tertunggak.', '- Siasatan lanjut mengikut keperluan.');
  const nextSlot = slot === '0800H' ? '1300H' : slot === '1300H' ? '1700H' : slot === '1700H' ? '2330H' : '0800H';
  wa.push('', '*5. KEMAS KINI SETERUSNYA*', nextSlot);

  return {
    date: today,
    epiweek: `ME ${w.week}/${w.year}`,
    generated_at: new Date(ctx.now).toISOString(),
    sync_time: ctx.syncAt ? new Date(ctx.syncAt).toISOString() : null,
    slot,
    provisional,
    stale: ctx.stale,
    text: lines.join('\n'),
    whatsapp: wa.join('\n'),
    table: table.map(({ disease, today, yesterday, week, ytd }) => ({ disease, today, yesterday, week, ytd }))
  };
}

export function buildWeeklyReport(cases: CaseView[], alerts: Alert[], year: number, week: number, rules: DiseaseRule[], now: number, demo: boolean): WeeklyReport {
  const nameOf = (k: string) => rules.find((r) => r.code === k)?.name_ms ?? k;
  const { start, end } = epiWeekRange(year, week);
  const prevW = epiWeek(addDays(start, -1));
  const prev = epiWeekRange(prevW.year, prevW.week);
  const ly = epiWeekRange(year - 1, Math.min(week, 52));
  const valid = cases.filter((c) => c.registration_status !== 'duplicate');
  const within = (a: string, b: string) => valid.filter((c) => { const d = nd(c); return d != null && d >= a && d <= b; });
  const cur = within(start, end);
  const pv = within(prev.start, prev.end);
  const lyc = within(ly.start, ly.end);
  const cum = within(week1Start(year), end);
  const hasLy = valid.some((c) => { const d = nd(c); return d != null && d <= ly.end; });
  const codes = new Set([...cur, ...pv].map((c) => c.disease));
  const n = (arr: CaseView[], k: string) => arr.filter((c) => c.disease === k).length;
  const table = [...codes].map((k) => ({ disease: nameOf(k), this_week: n(cur, k), prev_week: n(pv, k), same_week_last_year: hasLy ? n(lyc, k) : null, cumulative: n(cum, k) })).sort((a, b) => b.this_week - a.this_week);
  const wkAlerts = alerts.filter((a) => { const d = klDate(a.detected_at); return d >= start && d <= end; });
  const topMukim = sortedEntries(countBy(cur, (c) => c.mukim), 5);
  const lines = [
    'LAPORAN MINGGUAN SURVELAN PENYAKIT BERJANGKIT',
    'PKD: Segamat',
    `Minggu Epidemiologi: ME ${week}/${year} (${fmtDate(start)} – ${fmtDate(end)})`,
    ...(demo ? ['[MOD DEMO — DATA SINTETIK]'] : []),
    '',
    '1. RINGKASAN',
    `• Jumlah notifikasi ME ${week}: ${cur.length} kes (ME sebelumnya: ${pv.length}; ME sama tahun lepas: ${hasLy ? lyc.length : 'tiada data'})`,
    `• Kumulatif ME 1–${week}/${year}: ${cum.length} kes`,
    '',
    '2. MENGIKUT PENYAKIT',
    'Penyakit | ME semasa | ME sebelumnya | ME sama tahun lepas | Kumulatif',
    ...table.map((r) => `${r.disease} | ${r.this_week} | ${r.prev_week} | ${r.same_week_last_year ?? '-'} | ${r.cumulative}`),
    '',
    '3. TABURAN MENGIKUT MUKIM',
    ...(topMukim.length ? topMukim.map((m) => `• ${m.key}: ${m.count}`) : ['• Tiada']),
    '',
    '4. AMARAN AWAL DALAM MINGGU INI',
    ...(wkAlerts.length ? wkAlerts.map((a) => `• ${a.code} ${a.disease_name} — ${a.locality ?? a.mukim ?? 'Daerah'} (${a.case_count} kes) — ${AST_MS[a.status]}`) : ['• Tiada']),
    '',
    `Dijana: ${klDateTime(now)} oleh EpiWatch PKD. Trend berdasarkan tarikh notifikasi.`
  ];
  return { year, week, start, end, generated_at: new Date(now).toISOString(), text: lines.join('\n'), table };
}
