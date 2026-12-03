import type { CaseFilter, CaseRecord, CaseView, DateField, SortKey, StatusKey } from '../lib/types';
import { klDate, periodRange } from '../lib/time';
import { INCOMPLETE_FLAGS, isDone, isExcluded } from './derive';

export function caseDate(c: CaseRecord, f: DateField): string | null {
  switch (f) {
    case 'onset':
      return c.onset_date;
    case 'diagnosis':
      return c.diagnosis_date;
    case 'notification':
      return c.notified_at ? klDate(c.notified_at) : null;
    case 'receipt':
      return c.received_at ? klDate(c.received_at) : null;
    case 'registration':
      return c.registered_at ? klDate(c.registered_at) : null;
  }
}

export function matchStatus(c: CaseView, s: StatusKey): boolean {
  switch (s) {
    case 'all':
      return true;
    case 'new':
      return c.is_new;
    case 'pending_registration':
      return c.registration_status === 'pending';
    case 'registered':
      return c.registration_status === 'registered';
    case 'pending_investigation':
      return c.registration_status === 'registered' && c.investigation_status === 'not_started' && !c.closed;
    case 'in_progress':
      return c.investigation_status === 'in_progress' && !c.closed;
    case 'no_action':
      return !isExcluded(c) && !isDone(c) && c.action_documentation !== 'documented';
    case 'confirmed_no_action':
      return c.action_documentation === 'confirmed_none';
    case 'overdue':
      return c.overdue;
    case 'completed':
      return isDone(c) && !isExcluded(c);
    case 'closed':
      return c.closed;
    case 'referred':
      return c.registration_status === 'referred';
    case 'rejected_duplicate':
      return c.registration_status === 'rejected' || c.registration_status === 'duplicate';
    case 'unknown':
      return c.registration_status === 'unknown' || c.investigation_status === 'unknown';
    case 'incomplete':
      return c.dq_flags.some((f) => INCOMPLETE_FLAGS.has(f));
    case 'pending_geocode':
      return c.dq_flags.includes('pending_geocode') || c.dq_flags.includes('low_confidence_geocode');
    case 'late':
      return c.late_notification === true;
    case 'outbreak':
      return !!c.outbreak_id;
  }
  return true;
}

const PRI: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
export function sortCases(cs: CaseView[], sort: SortKey): CaseView[] {
  const a = [...cs];
  const t = (c: CaseView) => (c.received_at ? Date.parse(c.received_at) : 0);
  const s = (x: string | null) => x ?? '￿';
  switch (sort) {
    case 'priority':
      a.sort((x, y) => PRI[x.priority] - PRI[y.priority] || Number(y.overdue) - Number(x.overdue) || t(x) - t(y));
      break;
    case 'longest':
      a.sort((x, y) => Number(isDone(x) || isExcluded(x)) - Number(isDone(y) || isExcluded(y)) || t(x) - t(y));
      break;
    case 'disease':
      a.sort((x, y) => x.disease_name.localeCompare(y.disease_name) || t(y) - t(x));
      break;
    case 'locality':
      a.sort((x, y) => s(x.mukim).localeCompare(s(y.mukim)) || s(x.locality).localeCompare(s(y.locality)) || t(y) - t(x));
      break;
    case 'officer':
      a.sort((x, y) => s(x.assigned_officer).localeCompare(s(y.assigned_officer)) || t(y) - t(x));
      break;
    default:
      a.sort((x, y) => t(y) - t(x));
  }
  return a;
}

export function applyFilter(cases: CaseView[], f: CaseFilter, today: string): CaseView[] {
  let out = cases;
  if (f.ids && f.ids.length) {
    const ids = new Set(f.ids);
    out = out.filter((c) => ids.has(c.id));
  }
  if (f.period && f.period !== 'all') {
    const r = periodRange(f.period, today, f.from, f.to);
    const df = f.dateField ?? 'notification';
    out = out.filter((c) => {
      const d = caseDate(c, df);
      return d != null && d >= r.from && d <= r.to;
    });
  }
  if (f.disease) out = out.filter((c) => c.disease === f.disease);
  if (f.mukim) out = out.filter((c) => c.mukim === f.mukim);
  if (f.locality) out = out.filter((c) => c.locality === f.locality);
  if (f.facility) out = out.filter((c) => c.facility === f.facility);
  if (f.officer) out = out.filter((c) => c.assigned_officer === f.officer);
  if (f.status && f.status !== 'all') out = out.filter((c) => matchStatus(c, f.status!));
  if (f.newSinceSync) out = out.filter((c) => c.new_since_sync);
  if (f.search) {
    const q = f.search.trim().toLowerCase();
    out = out.filter((c) =>
      [c.case_ref, c.notification_id, c.registration_no, c.disease_name, c.disease, c.facility, c.locality, c.mukim, c.institution]
        .some((v) => v && v.toLowerCase().includes(q))
    );
  }
  return sortCases(out, f.sort ?? 'recent');
}

/** Serialise a filter to URL search params (and back) so KPI cards can deep-link into the line listing. */
export function filterToParams(f: CaseFilter): string {
  const p = new URLSearchParams();
  Object.entries(f).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '' || k === 'page' || k === 'pageSize') return;
    p.set(k, Array.isArray(v) ? v.join(',') : String(v));
  });
  return p.toString();
}
export function paramsToFilter(p: URLSearchParams): CaseFilter {
  const f: CaseFilter = {};
  p.forEach((v, k) => {
    if (k === 'newSinceSync') f.newSinceSync = v === 'true';
    else if (k === 'ids') f.ids = v.split(',');
    else (f as Record<string, unknown>)[k] = v;
  });
  return f;
}
