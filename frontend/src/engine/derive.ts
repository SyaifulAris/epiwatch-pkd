import type { CaseCategory, CaseRecord, CaseView, DiseaseRule } from '../lib/types';
import { DAY, HOUR, klDate, klMidnight } from '../lib/time';

export const AGE_GROUPS = ['<1', '1-4', '5-9', '10-14', '15-19', '20-29', '30-39', '40-49', '50-59', '60+', 'TD'];
export function ageGroup(age: number | null): string {
  if (age == null || !isFinite(age)) return 'TD';
  if (age < 1) return '<1';
  if (age < 5) return '1-4';
  if (age < 10) return '5-9';
  if (age < 15) return '10-14';
  if (age < 20) return '15-19';
  if (age < 30) return '20-29';
  if (age < 40) return '30-39';
  if (age < 50) return '40-49';
  if (age < 60) return '50-59';
  return '60+';
}

export interface DeriveContext {
  now: number;
  rules: Map<string, DiseaseRule>;
  bbox: [number, number, number, number]; // minLat, minLng, maxLat, maxLng
  lastSyncId: string | null;
}

const EXCLUDED = new Set(['rejected', 'duplicate', 'referred']);
export const isExcluded = (c: CaseRecord) => EXCLUDED.has(c.registration_status);
export const isDone = (c: CaseRecord) => c.closed || c.investigation_status === 'completed';

export const DQ_LABELS: Record<string, [string, string]> = {
  missing_notification_id: ['ID notifikasi tiada', 'Missing notification ID'],
  missing_disease: ['Penyakit tiada', 'Missing disease'],
  missing_classification: ['Klasifikasi kes tiada', 'Missing case classification'],
  missing_onset: ['Tarikh onset tiada', 'Missing onset date'],
  missing_notification_date: ['Tarikh notifikasi tiada', 'Missing notification date'],
  inconsistent_dates: ['Tarikh tidak konsisten', 'Inconsistent dates'],
  missing_investigation_status: ['Status siasatan tiada', 'Missing investigation status'],
  missing_locality: ['Lokaliti tiada', 'Missing locality'],
  invalid_coordinates: ['Koordinat tidak sah', 'Invalid coordinates'],
  outside_district: ['Koordinat di luar daerah', 'Coordinates outside district'],
  low_confidence_geocode: ['Geokod keyakinan rendah / anggaran', 'Low-confidence / approximate geocode'],
  pending_geocode: ['Belum digeokod', 'Pending geocoding'],
  probable_duplicate: ['Kemungkinan berganda', 'Probable duplicate'],
  stale_source: ['Rekod sumber tidak dikemas kini >14 hari (kes terbuka)', 'Stale source record (>14 days, open case)']
};
export const INCOMPLETE_FLAGS = new Set([
  'missing_notification_id', 'missing_disease', 'missing_classification', 'missing_onset',
  'missing_notification_date', 'missing_locality', 'missing_investigation_status'
]);

export function dqFlags(c: CaseRecord, bbox: [number, number, number, number], now: number): string[] {
  const f: string[] = [];
  if (!c.notification_id) f.push('missing_notification_id');
  if (!c.disease) f.push('missing_disease');
  if (c.case_classification === 'unknown') f.push('missing_classification');
  if (!c.onset_date) f.push('missing_onset');
  if (!c.notified_at) f.push('missing_notification_date');
  if (c.investigation_status === 'unknown') f.push('missing_investigation_status');
  if (!c.locality && !c.mukim) f.push('missing_locality');
  const nd = c.notified_at ? klDate(c.notified_at) : null;
  const bad =
    (c.onset_date && c.diagnosis_date && c.onset_date > c.diagnosis_date) ||
    (c.diagnosis_date && nd && c.diagnosis_date > nd) ||
    (c.onset_date && nd && c.onset_date > nd) ||
    (c.registered_at && c.received_at && Date.parse(c.registered_at) < Date.parse(c.received_at) - HOUR) ||
    (c.received_at && c.notified_at && Date.parse(c.received_at) < Date.parse(c.notified_at) - HOUR);
  if (bad) f.push('inconsistent_dates');
  if (c.lat == null && c.lng == null) f.push('pending_geocode');
  else if (c.lat == null || c.lng == null || !isFinite(c.lat) || !isFinite(c.lng) || Math.abs(c.lat) > 90 || Math.abs(c.lng) > 180) f.push('invalid_coordinates');
  else if (c.lat < bbox[0] || c.lat > bbox[2] || c.lng < bbox[1] || c.lng > bbox[3]) f.push('outside_district');
  else if (c.coord_source === 'locality_centroid' || (c.geocode_confidence != null && c.geocode_confidence < 0.6)) {
    if (!c.geocode_verified) f.push('low_confidence_geocode');
  }
  if (c.probable_duplicate_of) f.push('probable_duplicate');
  if (!isDone(c) && !isExcluded(c) && now - Date.parse(c.last_updated_at) > 14 * DAY) f.push('stale_source');
  return f;
}

export function deriveCase(c: CaseRecord, ctx: DeriveContext): CaseView {
  const rule = ctx.rules.get(c.disease);
  const active = rule?.status === 'active';
  const rec = c.received_at ? Date.parse(c.received_at) : null;
  const deadline = rec != null && active && rule!.investigation_deadline_hours != null ? rec + rule!.investigation_deadline_hours * HOUR : null;
  const done = isDone(c);
  const excl = isExcluded(c);
  const firstAction = c.first_action_at ? Date.parse(c.first_action_at) : null;
  // Overdue = verified/active deadline has passed and no public health action is documented yet.
  const overdue = !excl && !done && firstAction == null && deadline != null && ctx.now > deadline;

  // Late notification: only assessable when an ACTIVE rule defines a deadline and both timestamps exist.
  // Diagnosis is a date only, so the delay is measured from the END of the diagnosis day (conservative).
  let late: boolean | null = null;
  if (active && rule!.notification_deadline_hours != null && c.notified_at && c.diagnosis_date) {
    const from = klMidnight(c.diagnosis_date) + DAY;
    late = Date.parse(c.notified_at) - from > rule!.notification_deadline_hours * HOUR;
  }

  let category: CaseCategory;
  if (c.registration_status === 'rejected' || c.registration_status === 'duplicate') category = 'rejected_duplicate';
  else if (c.registration_status === 'referred') category = 'referred';
  else if (c.closed) category = 'closed';
  else if (c.investigation_status === 'completed') category = 'completed';
  else if (overdue) category = 'overdue';
  else if (c.registration_status === 'pending') category = 'pending_registration';
  else if (c.registration_status === 'unknown' || c.investigation_status === 'unknown') category = 'unknown';
  else if (c.investigation_status === 'in_progress') category = 'in_progress';
  else category = 'pending_investigation';

  return {
    ...c,
    disease_name: rule?.name_ms ?? c.disease,
    priority: rule?.priority ?? 'low',
    age_group: ageGroup(c.age),
    action_deadline: deadline != null ? new Date(deadline).toISOString() : null,
    elapsed_hours: rec != null ? Math.max(0, (ctx.now - rec) / HOUR) : null,
    overdue,
    late_notification: late,
    category,
    is_new: rec != null && ctx.now - rec <= 24 * HOUR,
    new_since_sync: !!ctx.lastSyncId && c.first_seen_sync_id === ctx.lastSyncId,
    dq_flags: dqFlags(c, ctx.bbox, ctx.now)
  };
}
