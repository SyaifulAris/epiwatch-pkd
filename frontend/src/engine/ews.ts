/* Epidemiological Early Warning Engine (browser mirror of backend/app/services/ews.py).
 * Produces SIGNALS for epidemiological verification. It never declares an outbreak:
 * only authorised personnel can move an alert to "confirmed".
 */
import type { Alert, AlertMethod, AlertSeverity, AlertStatus, CaseView, DiseaseRule } from '../lib/types';
import { DAY, HOUR, addDays, klDate, klDateTime } from '../lib/time';
import { groupBy, haversine, mean, poissonUpperTail, round, sd } from '../lib/utils';
import { isExcluded } from './derive';

export interface Signal {
  disease: string;
  disease_name: string;
  method: AlertMethod;
  severity: AlertSeverity;
  rule_code: string;
  trigger: string;
  group_key: string;
  locality: string | null;
  mukim: string | null;
  case_ids: string[];
  window_hours: number;
  evidence: string[];
  center: { lat: number; lng: number; radius_m: number } | null;
  demo_rule: boolean;
  recommended_actions: string[];
}

export const ACTIVE_STATUSES: AlertStatus[] = ['new', 'acknowledged', 'under_verification', 'confirmed'];
const precise = (c: CaseView) =>
  c.lat != null && c.lng != null && c.coord_source !== 'locality_centroid' &&
  !c.dq_flags.includes('outside_district') && !c.dq_flags.includes('invalid_coordinates');

const sevFromPriority = (p: DiseaseRule['priority']): AlertSeverity =>
  p === 'critical' ? 'critical' : p === 'high' ? 'high' : p === 'medium' ? 'moderate' : 'information';

export function dbscan(points: { id: string; lat: number; lng: number }[], epsM: number, minPts: number): string[][] {
  const n = points.length;
  const label = new Array<number>(n).fill(-2);
  const nb = (i: number) => {
    const r: number[] = [];
    for (let j = 0; j < n; j++) if (haversine(points[i].lat, points[i].lng, points[j].lat, points[j].lng) <= epsM) r.push(j);
    return r;
  };
  let cid = 0;
  for (let i = 0; i < n; i++) {
    if (label[i] !== -2) continue;
    const N = nb(i);
    if (N.length < minPts) {
      label[i] = -1;
      continue;
    }
    label[i] = cid;
    const queue = N.filter((j) => j !== i);
    while (queue.length) {
      const j = queue.shift()!;
      if (label[j] === -1) label[j] = cid;
      if (label[j] !== -2) continue;
      label[j] = cid;
      const N2 = nb(j);
      if (N2.length >= minPts) queue.push(...N2);
    }
    cid++;
  }
  const out: string[][] = Array.from({ length: cid }, () => []);
  label.forEach((l, i) => l >= 0 && out[l].push(points[i].id));
  return out;
}

function dailyCounts(cs: CaseView[]): Map<string, number> {
  const m = new Map<string, number>();
  cs.forEach((c) => {
    if (!c.notified_at) return;
    const d = klDate(c.notified_at);
    m.set(d, (m.get(d) ?? 0) + 1);
  });
  return m;
}
const sumDays = (m: Map<string, number>, end: string, days: number) => {
  let s = 0;
  for (let i = 0; i < days; i++) s += m.get(addDays(end, -i)) ?? 0;
  return s;
};

export function detectSignals(cases: CaseView[], rules: DiseaseRule[], now: number): Signal[] {
  const today = klDate(now);
  const out: Signal[] = [];
  const eligible = cases.filter((c) => !isExcluded(c) && !c.probable_duplicate_of && c.received_at);
  const byDisease = groupBy(eligible, (c) => c.disease);

  for (const rule of rules) {
    if (rule.status !== 'active') continue;
    const cs = byDisease.get(rule.code) ?? [];
    if (!cs.length) continue;
    const base = { disease: rule.code, disease_name: rule.name_ms, rule_code: rule.code, demo_rule: rule.demo_only, recommended_actions: rule.recommended_actions };

    // A. Rule-based: single case of a high-priority disease
    if (rule.single_case_alert) {
      cs.filter((c) => now - Date.parse(c.received_at!) <= 72 * HOUR).forEach((c) => {
        out.push({
          ...base,
          method: 'rule_single',
          severity: 'critical',
          trigger: `Kes tunggal penyakit keutamaan tinggi: ${rule.name_ms}`,
          group_key: `case:${c.id}`,
          locality: c.locality,
          mukim: c.mukim,
          case_ids: [c.id],
          window_hours: 72,
          center: precise(c) ? { lat: c.lat!, lng: c.lng!, radius_m: 500 } : null,
          evidence: [
            `1 kes (${c.case_classification}) dinotifikasi ${klDateTime(c.notified_at)} oleh ${c.facility ?? 'fasiliti tidak diketahui'}.`,
            `Peraturan ${rule.code}: amaran kes tunggal diaktifkan.`,
            c.lab_confirmed ? 'Pengesahan makmal: positif.' : 'Pengesahan makmal: belum/tiada.'
          ]
        });
      });
    }

    // B. Rule-based temporal clustering by locality/institution, or C. spatial (DBSCAN radius)
    if (rule.cluster.enabled) {
      const cfg = rule.cluster;
      const recent = cs.filter((c) => Date.parse(c.received_at!) >= now - cfg.window_days * DAY);
      const link = cfg.require_linkage ? ['Peraturan memerlukan pautan epidemiologi — sahkan secara manual sebelum pengesahan wabak.'] : [];
      if (cfg.group_by === 'radius') {
        const pts = recent.filter(precise).map((c) => ({ id: c.id, lat: c.lat!, lng: c.lng! }));
        const excluded = recent.length - pts.length;
        dbscan(pts, cfg.radius_m, cfg.min_cases).forEach((ids) => {
          const members = recent.filter((c) => ids.includes(c.id));
          const lat = mean(members.map((m) => m.lat!));
          const lng = mean(members.map((m) => m.lng!));
          out.push({
            ...base,
            method: 'spatial',
            severity: sevFromPriority(rule.priority),
            trigger: `${ids.length} kes dalam radius ${cfg.radius_m} m dalam ${cfg.window_days} hari`,
            group_key: `sp:${[...ids].sort()[0]}`,
            locality: members[0].locality,
            mukim: members[0].mukim,
            case_ids: ids,
            window_hours: cfg.window_days * 24,
            center: { lat, lng, radius_m: cfg.radius_m },
            evidence: [
              `DBSCAN (eps ${cfg.radius_m} m, minPts ${cfg.min_cases}) mengenal pasti ${ids.length} kes.`,
              `Koordinat anggaran (centroid lokaliti) dan koordinat tidak sah dikecualikan: ${excluded} rekod.`,
              ...link
            ]
          });
        });
      } else {
        const key = (c: CaseView) => (cfg.group_by === 'institution' ? c.institution : c.locality ? `${c.mukim ?? ''}|${c.locality}` : null);
        groupBy(recent, key).forEach((members, k) => {
          if (members.length < cfg.min_cases) return;
          const first = members.reduce((a, b) => (a.received_at! < b.received_at! ? a : b));
          const span = (now - Date.parse(first.received_at!)) / HOUR;
          const pts = members.filter(precise);
          out.push({
            ...base,
            method: 'rule_cluster',
            severity: sevFromPriority(rule.priority),
            trigger: cfg.group_by === 'institution'
              ? `${members.length} notifikasi berkaitan institusi yang sama dalam ${cfg.window_days * 24} jam`
              : `${members.length} kes di lokaliti yang sama dalam ${cfg.window_days} hari`,
            group_key: `${cfg.group_by}:${k}`,
            locality: cfg.group_by === 'institution' ? members[0].institution : members[0].locality,
            mukim: members[0].mukim,
            case_ids: members.map((m) => m.id),
            window_hours: Math.round(span),
            center: pts.length ? { lat: mean(pts.map((p) => p.lat!)), lng: mean(pts.map((p) => p.lng!)), radius_m: 500 } : null,
            evidence: [
              `${members.length} kes ${rule.name_ms} (ambang peraturan: ≥${cfg.min_cases} dalam ${cfg.window_days} hari).`,
              `Kes pertama diterima ${klDateTime(first.received_at)}; tempoh ${round(span, 0)} jam.`,
              cfg.group_by === 'institution' ? `Institusi: ${members[0].institution}` : `Lokaliti: ${members[0].locality}, ${members[0].mukim}`,
              ...link
            ]
          });
        });
      }
    }

    // D. Statistical surveillance (aberration detection)
    if (rule.statistical.enabled) {
      const st = rule.statistical;
      const groups = st.level === 'mukim' ? groupBy(cs, (c) => c.mukim) : new Map([['Daerah', cs]]);
      groups.forEach((members, g) => {
        const daily = dailyCounts(members);
        const recent7 = members.filter((c) => c.notified_at && klDate(c.notified_at) > addDays(today, -7));
        let x = recent7.length;
        let ids = recent7.map((c) => c.id);
        let signal = false;
        let ev: string[] = [];
        if (st.method === 'poisson') {
          const blocks = [];
          for (let b = 2; b <= 9; b++) blocks.push(sumDays(daily, addDays(today, -7 * b), 7));
          const lambda = Math.max(mean(blocks), 0.5);
          const p = poissonUpperTail(x, lambda);
          signal = x >= st.min_cases && p < st.threshold;
          ev = [`7 hari terakhir: ${x} kes; baseline λ = ${round(lambda, 2)}/minggu (8 minggu, jalur pengawal 1 minggu).`, `P(X ≥ ${x}) = ${p.toExponential(2)} (ambang α = ${st.threshold}).`];
        } else if (st.method === 'moving_average') {
          const blocks = [];
          for (let b = 2; b <= 9; b++) blocks.push(sumDays(daily, addDays(today, -7 * b), 7));
          const m = mean(blocks);
          const s = Math.max(sd(blocks), 1);
          signal = x >= st.min_cases && x > m + st.threshold * s;
          ev = [`7 hari terakhir: ${x}; purata bergerak ${round(m, 2)} ± ${round(s, 2)} (k = ${st.threshold}).`];
        } else if (st.method === 'ears_c2') {
          const t = addDays(today, -1); // last complete day
          const xt = daily.get(t) ?? 0;
          const b: number[] = [];
          for (let i = 3; i <= 9; i++) b.push(daily.get(addDays(t, -i)) ?? 0);
          const m = mean(b);
          const s = Math.max(sd(b), 0.5);
          const c2 = (xt - m) / s;
          x = xt;
          ids = members.filter((c) => c.notified_at && klDate(c.notified_at) === t).map((c) => c.id);
          signal = xt >= st.min_cases && c2 > st.threshold;
          ev = [`EARS C2 bagi ${t}: kiraan ${xt}, baseline hari t-9..t-3 = ${round(m, 2)} ± ${round(s, 2)}, C2 = ${round(c2, 2)} (ambang ${st.threshold}).`];
        } else {
          // historical limits (Farrington Flexible runs in the backend only; browser uses historical limits)
          const hist: number[] = [];
          for (let y = 1; y <= 3; y++) for (let k = -2; k <= 2; k++) {
            const end = addDays(today, -364 * y + 7 * k);
            if (members.some((c) => c.notified_at && klDate(c.notified_at) <= addDays(end, -6))) hist.push(sumDays(daily, end, 7));
          }
          if (hist.length >= 10) {
            const m = mean(hist);
            const s = Math.max(sd(hist), 1);
            signal = x >= st.min_cases && x > m + st.threshold * s;
            ev = [`7 hari terakhir: ${x}; had sejarah (minggu setara, ${hist.length} tetingkap) = ${round(m, 2)} + ${st.threshold}×${round(s, 2)}.`];
          } else ev = ['Data sejarah tidak mencukupi (< 2 tahun) — kaedah tidak digunakan.'];
        }
        if (!signal) return;
        out.push({
          ...base,
          method: 'statistical',
          severity: 'moderate',
          trigger: `Peningkatan ${rule.name_ms} melebihi baseline${st.level === 'mukim' ? ` di Mukim ${g}` : ' peringkat daerah'}`,
          group_key: `stat:${st.level}:${g}`,
          locality: null,
          mukim: st.level === 'mukim' ? g : null,
          case_ids: ids,
          window_hours: st.method === 'ears_c2' ? 24 : 168,
          center: null,
          evidence: [...ev, 'Isyarat statistik bergantung kepada kelengkapan pelaporan; sahkan dengan semakan kes dan lokaliti.']
        });
      });
    }
  }
  return out;
}

export function mergeAlerts(existing: Alert[], signals: Signal[], nowIso: string): { alerts: Alert[]; created: Alert[]; updated: Alert[] } {
  const alerts = existing.map((a) => ({ ...a, case_ids: [...a.case_ids], events: [...a.events] }));
  const created: Alert[] = [];
  const updated: Alert[] = [];
  const datePart = klDate(nowIso).replace(/-/g, '');
  let seq = alerts.filter((a) => a.code.includes(datePart)).length;
  for (const s of signals) {
    const open = alerts.find(
      (a) => ACTIVE_STATUSES.includes(a.status) && a.disease === s.disease && a.method === s.method &&
        (a.group_key === s.group_key || a.case_ids.some((id) => s.case_ids.includes(id)))
    );
    if (open) {
      const fresh = s.case_ids.filter((id) => !open.case_ids.includes(id));
      if (fresh.length) {
        open.case_ids.push(...fresh);
        open.case_count = open.case_ids.length;
        open.new_cases_since_review += fresh.length;
        open.updated_at = nowIso;
        open.evidence = s.evidence;
        open.events.push({ at: nowIso, by: 'Sistem', from: open.status, to: open.status, note: `${fresh.length} kes baharu dikaitkan dengan amaran ini.` });
        updated.push(open);
      }
      continue;
    }
    // Suppress re-alerting a closed cluster unless new cases appear.
    const closed = alerts.find((a) => !ACTIVE_STATUSES.includes(a.status) && a.disease === s.disease && a.group_key === s.group_key && s.case_ids.every((id) => a.case_ids.includes(id)));
    if (closed) continue;
    seq++;
    const a: Alert = {
      id: `al-${datePart}-${seq}-${s.disease}`,
      code: `EWS-${datePart}-${String(seq).padStart(3, '0')}`,
      disease: s.disease,
      disease_name: s.disease_name,
      severity: s.severity,
      status: 'new',
      method: s.method,
      rule_code: s.rule_code,
      trigger: s.trigger,
      group_key: s.group_key,
      locality: s.locality,
      mukim: s.mukim,
      case_ids: s.case_ids,
      case_count: s.case_ids.length,
      window_hours: s.window_hours,
      detected_at: nowIso,
      updated_at: nowIso,
      evidence: s.evidence,
      recommended_actions: s.recommended_actions,
      assigned_officer: null,
      outbreak_id: null,
      new_cases_since_review: 0,
      center: s.center,
      demo_rule: s.demo_rule,
      events: [{ at: nowIso, by: 'Sistem', from: null, to: 'new', note: 'Isyarat dikesan selepas synchronisation. Status: menunggu verifikasi epidemiologi.' }]
    };
    alerts.unshift(a);
    created.push(a);
  }
  return { alerts, created, updated };
}

/** Allowed lifecycle transitions: New → Acknowledged → Under Verification → Confirmed / Dismissed → Resolved. */
export const TRANSITIONS: Record<AlertStatus, AlertStatus[]> = {
  new: ['acknowledged', 'dismissed'],
  acknowledged: ['under_verification', 'dismissed'],
  under_verification: ['confirmed', 'dismissed'],
  confirmed: ['resolved'],
  dismissed: ['resolved'],
  resolved: []
};
