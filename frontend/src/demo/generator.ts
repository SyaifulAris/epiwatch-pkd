/* Deterministic SYNTHETIC notification generator for demonstration mode.
 * Records are generated per day from a seeded PRNG, so the history is stable between visits.
 * A "planned" workflow timeline is stored per record; the status shown is the status at the
 * time of the latest successful (simulated) synchronisation.
 */
import type { CaseClass, CaseRecord, CoordSource, RegStatus, Sex } from '../lib/types';
import { DAY, HOUR, addDays, klAt, klDate, klMidnight, nextSlotAfter, week1Start } from '../lib/time';
import { pick, poissonSample, rngFor, weightedPick } from '../lib/utils';
import { FACILITIES, INSTITUTIONS, MUKIMS, OFFICERS, institutionPoint, localityCenter } from './geo';

export interface BaseRecord {
  id: string;
  notification_id: string;
  disease: string;
  case_classification: CaseClass;
  age: number | null;
  sex: Sex;
  nationality: string | null;
  onset_date: string | null;
  diagnosis_date: string | null;
  notified_at: number;
  received_at: number;
  facility: string;
  facility_type: string;
  lab_confirmed: boolean | null;
  admitted: boolean | null;
  mukim: string;
  locality: string | null;
  premise_category: string | null;
  institution: string | null;
  lat: number | null;
  lng: number | null;
  coord_source: CoordSource | null;
  geocode_confidence: number | null;
  geocode_verified: boolean;
  reg_outcome: RegStatus;
  reg_at: number | null;
  action_at: number | null;
  completed_at: number | null;
  closed_at: number | null;
  inv_unknown: boolean;
  officer: string;
  unit: string;
  outbreak_id: string | null;
  probable_duplicate_of: string | null;
}

interface RateDef { code: string; lambda: number; amp?: number; peak?: number; ages: [number, number]; inst?: number; instTypes?: string[]; lab: number; admit: number; onset: [number, number] }
const RATES: RateDef[] = [
  { code: 'DENGUE', lambda: 3.0, amp: 0.45, peak: 20, ages: [3, 75], lab: 0.85, admit: 0.4, onset: [2, 5] },
  { code: 'HFMD', lambda: 1.3, amp: 0.5, peak: 130, ages: [0, 7], inst: 0.45, instTypes: ['Taska', 'Tadika'], lab: 0.05, admit: 0.03, onset: [1, 3] },
  { code: 'TB', lambda: 1.0, ages: [15, 80], lab: 0.7, admit: 0.25, onset: [20, 60] },
  { code: 'FOOD_POISONING', lambda: 0.25, ages: [5, 60], inst: 0.4, instTypes: ['Sekolah Rendah', 'Asrama', 'Premis makanan', 'Tempat kerja'], lab: 0.1, admit: 0.15, onset: [0, 1] },
  { code: 'LEPTO', lambda: 0.2, amp: 0.3, peak: 340, ages: [15, 65], lab: 0.6, admit: 0.6, onset: [3, 7] },
  { code: 'OTHER', lambda: 0.15, ages: [1, 70], lab: 0.4, admit: 0.2, onset: [1, 5] },
  { code: 'PERTUSSIS', lambda: 0.03, ages: [0, 2], lab: 0.6, admit: 0.6, onset: [7, 14] },
  { code: 'MEASLES', lambda: 0.025, ages: [1, 20], lab: 0.3, admit: 0.3, onset: [3, 5] },
  { code: 'ILI_CLUSTER', lambda: 0.02, ages: [5, 60], inst: 0.9, instTypes: ['Sekolah Rendah', 'Asrama', 'Rumah penjagaan'], lab: 0.3, admit: 0.05, onset: [1, 3] },
  { code: 'HEPA', lambda: 0.02, ages: [5, 50], lab: 0.9, admit: 0.3, onset: [5, 10] },
  { code: 'TYPHOID', lambda: 0.01, ages: [5, 60], lab: 0.9, admit: 0.8, onset: [5, 10] },
  { code: 'MALARIA', lambda: 0.01, ages: [18, 50], lab: 1, admit: 0.8, onset: [3, 7] },
  { code: 'MENINGO', lambda: 0.002, ages: [1, 30], lab: 0.9, admit: 1, onset: [1, 2] },
  { code: 'DIPHTHERIA', lambda: 0.0015, ages: [1, 15], lab: 0.7, admit: 1, onset: [2, 4] },
  { code: 'AFP', lambda: 0.002, ages: [0, 14], lab: 0.2, admit: 1, onset: [1, 3] }
];

const dayOfYear = (d: string) => Math.floor((Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) - Date.UTC(+d.slice(0, 4), 0, 1)) / DAY) + 1;

function chooseFacility(r: () => number, mukim: string) {
  const u = r();
  if (u < 0.33) return FACILITIES[0];
  if (u < 0.75) return FACILITIES.find((f) => f.mukim === mukim && f.type === 'Klinik Kesihatan') ?? FACILITIES[1];
  return pick(r, FACILITIES.slice(8));
}

function place(r: () => number, mukim: string, locality: string | null, institution: string | null): Pick<BaseRecord, 'lat' | 'lng' | 'coord_source' | 'geocode_confidence' | 'geocode_verified'> {
  const u = r();
  if (u < 0.05 || !locality) return { lat: null, lng: null, coord_source: null, geocode_confidence: null, geocode_verified: false };
  const [clat, clng] = institution ? institutionPoint(institution) : localityCenter(mukim, locality);
  if (u < 0.15) return { lat: localityCenter(mukim, locality)[0], lng: localityCenter(mukim, locality)[1], coord_source: 'locality_centroid', geocode_confidence: 0.4, geocode_verified: false };
  const j = institution ? 0.0006 : 0.004;
  const lat = clat + (r() - 0.5) * j;
  const lng = clng + (r() - 0.5) * j;
  if (institution && u < 0.35) return { lat, lng, coord_source: 'premise', geocode_confidence: 0.95, geocode_verified: true };
  if (u < 0.3) return { lat, lng, coord_source: 'field_investigation', geocode_confidence: 0.98, geocode_verified: true };
  const conf = 0.55 + r() * 0.43;
  return { lat, lng, coord_source: 'address_geocode', geocode_confidence: Math.round(conf * 100) / 100, geocode_verified: conf > 0.9 };
}

function workflow(r: () => number, received: number) {
  const u = r();
  const reg_outcome: RegStatus = u < 0.015 ? 'referred' : u < 0.03 ? 'rejected' : u < 0.038 ? 'duplicate' : u < 0.046 ? 'unknown' : 'registered';
  const reg_at = reg_outcome === 'unknown' ? null : received + (0.5 + r() * r() * 34) * HOUR;
  const action_at = reg_outcome === 'registered' && r() > 0.02 ? reg_at! + (1 + r() * r() * 44) * HOUR : null;
  const completed_at = action_at != null ? action_at + (24 + r() * 144) * HOUR : null;
  const closed_at = completed_at != null ? completed_at + (24 + r() * 240) * HOUR : null;
  const off = pick(r, OFFICERS);
  return { reg_outcome, reg_at, action_at, completed_at, closed_at, inv_unknown: r() < 0.01, officer: off.name, unit: off.unit };
}

function makeRecord(day: string, def: RateDef, i: number): BaseRecord {
  const id = `${day.replace(/-/g, '')}-${def.code}-${i}`;
  const r = rngFor(id);
  const b = r();
  const minute = b < 0.8 ? 480 + r() * 540 : b < 0.95 ? 1020 + r() * 390 : r() < 0.5 ? 1410 + r() * 29 : r() * 480;
  const received = klMidnight(day) + Math.floor(minute) * 60_000;
  const notified = received - r() * 2.5 * HOUR;
  const late = r() < 0.15;
  const diagMs = notified - (late ? 30 + r() * 80 : r() * 20) * HOUR;
  const diagnosis_date = klDate(diagMs);
  const onset_date = r() < 0.08 ? null : addDays(diagnosis_date, -Math.round(def.onset[0] + r() * (def.onset[1] - def.onset[0])));
  const m = weightedPick(r, MUKIMS, (x) => x.weight);
  const locality = r() < 0.03 ? null : pick(r, m.localities);
  let institution: string | null = null;
  if (def.inst && r() < def.inst) {
    const opts = INSTITUTIONS.filter((x) => def.instTypes!.includes(x.type));
    const local = opts.filter((x) => x.mukim === m.name);
    if (opts.length) institution = pick(r, local.length ? local : opts).name;
  }
  const inst = institution ? INSTITUTIONS.find((x) => x.name === institution)! : null;
  const mukim = inst ? inst.mukim : m.name;
  const loc = inst ? inst.locality : locality;
  const fac = chooseFacility(r, mukim);
  const lab = r() < def.lab;
  const cls: CaseClass = r() < 0.02 ? 'unknown' : lab ? 'confirmed' : r() < 0.5 ? 'probable' : 'suspected';
  return {
    id,
    notification_id: '',
    disease: def.code,
    case_classification: cls,
    age: r() < 0.02 ? null : Math.round(def.ages[0] + r() * (def.ages[1] - def.ages[0])),
    sex: r() < 0.01 ? 'U' : r() < 0.52 ? 'M' : 'F',
    nationality: r() < 0.03 ? null : r() < 0.88 ? 'Warganegara' : 'Bukan Warganegara',
    onset_date,
    diagnosis_date,
    notified_at: notified,
    received_at: received,
    facility: fac.name,
    facility_type: fac.type,
    lab_confirmed: lab,
    admitted: r() < def.admit,
    mukim,
    locality: loc,
    premise_category: inst ? inst.type : 'Kediaman',
    institution,
    ...place(r, mukim, loc, institution),
    ...workflow(r, received),
    outbreak_id: null,
    probable_duplicate_of: null
  };
}

/* ---------- Test scenarios (relative to today) ---------- */
function scenarios(today: string): BaseRecord[] {
  const y = addDays(today, -1);
  const out: BaseRecord[] = [];
  const mk = (key: string, disease: string, day: string, hhmm: string, o: Partial<BaseRecord>): BaseRecord => {
    const id = `S-${today.replace(/-/g, '')}-${key}`;
    const base = makeRecord(day, RATES.find((r) => r.code === disease)!, 900);
    const received = klAt(day, hhmm);
    const r = rngFor(id);
    return { ...base, id, received_at: received, notified_at: received - 0.5 * HOUR, diagnosis_date: day, onset_date: addDays(day, -2), ...workflow(r, received), ...o };
  };
  // 1. HFMD: 3 cases linked to the same nursery within 48 h -> institution cluster signal
  const taska = 'Taska Demo Ceria';
  const [tl, tg] = institutionPoint(taska);
  const near = (k: number) => ({ lat: tl + k * 0.0002, lng: tg - k * 0.0002, coord_source: 'premise' as CoordSource, geocode_confidence: 0.95, geocode_verified: true });
  const hf = { mukim: 'Sungai Segamat', locality: 'Taman Demo Bukit Hijau', institution: taska, premise_category: 'Taska', case_classification: 'probable' as CaseClass };
  out.push(mk('HFMD1', 'HFMD', y, '10:05', { ...hf, age: 3, ...near(1) }));
  out.push(mk('HFMD2', 'HFMD', y, '15:20', { ...hf, age: 2, ...near(2) }));
  out.push(mk('HFMD3', 'HFMD', today, '09:12', { ...hf, age: 4, ...near(3), reg_at: null, reg_outcome: 'registered', action_at: null, completed_at: null, closed_at: null }));
  // 2. Dengue increase in Mukim Labis (7 extra cases over 6 days) -> statistical signal
  ['10:00', '11:30', '09:40', '14:10', '10:20', '08:30', '11:15'].forEach((t, i) => {
    const day = addDays(today, i < 5 ? -(5 - i) : 0);
    const [la, ln] = localityCenter('Labis', 'Taman Demo Labis Jaya');
    out.push(mk(`DEN${i}`, 'DENGUE', day, t, { mukim: 'Labis', locality: 'Taman Demo Labis Jaya', institution: null, premise_category: 'Kediaman', case_classification: 'confirmed', lab_confirmed: true, age: 18 + i * 7, lat: la + (i - 3) * 0.0007, lng: ln + (i % 3) * 0.0006, coord_source: 'address_geocode', geocode_confidence: 0.9, geocode_verified: true }));
  });
  // 3. Suspected measles (single high-priority case)
  out.push(mk('MEA1', 'MEASLES', today, '11:40', { mukim: 'Jementah', locality: 'Taman Demo Jementah Jaya', institution: null, age: 7, case_classification: 'suspected', lab_confirmed: false, facility: 'Hospital Daerah (Demo)', facility_type: 'Hospital Kerajaan', reg_at: klAt(today, '12:30'), reg_outcome: 'registered', action_at: null, completed_at: null, closed_at: null }));
  // 4. Food poisoning at a school hostel 3 days ago (already confirmed outbreak, seeded alert)
  const d3 = addDays(today, -3);
  const yyyy = today.slice(0, 4);
  [0, 1, 2, 3, 4].forEach((i) => {
    const [a, b] = institutionPoint('Asrama Demo SMK Seri Jaya');
    const rec = klAt(d3, `${String(9 + i).padStart(2, '0')}:${i * 7 + 5}`);
    out.push(mk(`FP${i}`, 'FOOD_POISONING', d3, `${String(9 + i).padStart(2, '0')}:${i * 7 + 5}`, {
      mukim: 'Chaah', locality: 'Taman Demo Chaah Baru', institution: 'Asrama Demo SMK Seri Jaya', premise_category: 'Asrama', age: 13 + i, case_classification: 'probable',
      lat: a + i * 0.0001, lng: b, coord_source: 'premise', geocode_confidence: 0.95, geocode_verified: true, outbreak_id: `WBK-SGT-${yyyy}-001`,
      reg_outcome: 'registered', reg_at: rec + 1 * HOUR, action_at: rec + 3 * HOUR, completed_at: null, closed_at: null
    }));
  });
  // 5. Probable duplicate notification (same patient profile, two facilities)
  const dupBase = { mukim: 'Sungai Segamat', locality: 'Taman Demo Yayasan', institution: null, age: 34, sex: 'M' as Sex, onset_date: addDays(today, -3), case_classification: 'confirmed' as CaseClass };
  const d1 = mk('DUP1', 'DENGUE', today, '10:45', { ...dupBase, facility: 'Klinik Swasta A (Demo)', facility_type: 'Klinik Swasta' });
  out.push(d1);
  out.push(mk('DUP2', 'DENGUE', today, '12:05', { ...dupBase, facility: 'Hospital Daerah (Demo)', facility_type: 'Hospital Kerajaan', probable_duplicate_of: d1.id, lat: d1.lat, lng: d1.lng }));
  // 6. Invalid coordinates (outside the district)
  out.push(mk('GEO1', 'TB', y, '14:30', { lat: 3.139, lng: 101.687, coord_source: 'address_geocode', geocode_confidence: 0.88, geocode_verified: false }));
  // 7. Late-night notification (reconciled at the 0800H sync)
  out.push(mk('LATE1', 'DENGUE', y, '23:45', {}));
  // 8. Cases never registered -> pending registration / overdue
  out.push(mk('OVD1', 'LEPTO', y, '08:20', { reg_outcome: 'registered', reg_at: null, action_at: null, completed_at: null, closed_at: null }));
  out.push(mk('OVD2', 'HFMD', addDays(today, -2), '09:00', { institution: null, premise_category: 'Kediaman', reg_outcome: 'registered', reg_at: null, action_at: null, completed_at: null, closed_at: null }));
  // 9. Missing data
  out.push(mk('MISS1', 'OTHER', today, '09:50', { onset_date: null, locality: null, case_classification: 'unknown', lat: null, lng: null, coord_source: null, geocode_confidence: null }));
  return out;
}

export function generateBase(today: string): BaseRecord[] {
  const start = week1Start(+today.slice(0, 4) - 2);
  const out: BaseRecord[] = [];
  for (let d = start; d <= today; d = addDays(d, 1)) {
    const doy = dayOfYear(d);
    for (const def of RATES) {
      const r = rngFor(`${d}|${def.code}`);
      const lam = def.lambda * (def.amp ? 1 + def.amp * Math.cos((2 * Math.PI * (doy - (def.peak ?? 0))) / 365) : 1);
      const n = poissonSample(r, lam);
      for (let i = 0; i < n; i++) out.push(makeRecord(d, def, i));
    }
  }
  out.push(...scenarios(today));
  out.sort((a, b) => a.received_at - b.received_at);
  const seq: Record<string, number> = {};
  out.forEach((r) => {
    const yr = klDate(r.received_at).slice(0, 4);
    seq[yr] = (seq[yr] ?? 0) + 1;
    r.notification_id = `DEMO-${yr}-${String(seq[yr]).padStart(6, '0')}`;
  });
  return out;
}

const iso = (ms: number | null) => (ms == null ? null : new Date(ms).toISOString());

/** Source snapshot of a record as retrieved at synchronisation time T. */
export function toCaseRecord(b: BaseRecord, T: number, firstSeen: { at: number; id: string }): CaseRecord {
  const regDone = b.reg_at != null && b.reg_at <= T;
  const registration_status: RegStatus = b.reg_outcome === 'unknown' ? 'unknown' : regDone ? b.reg_outcome : 'pending';
  const isReg = registration_status === 'registered';
  const act = isReg && b.action_at != null && b.action_at <= T;
  const comp = act && b.completed_at != null && b.completed_at <= T;
  const closed = comp && b.closed_at != null && b.closed_at <= T;
  const touched = [b.received_at, regDone ? b.reg_at : null, act ? b.action_at : null, comp ? b.completed_at : null, closed ? b.closed_at : null].filter((x): x is number => x != null);
  const yr = klDate(b.received_at).slice(0, 4);
  return {
    id: b.id,
    notification_id: b.notification_id,
    case_ref: `SGT-${yr.slice(2)}-${b.notification_id.slice(-6)}`,
    registration_no: regDone && isReg ? `JHR/SGT/${yr}/${b.notification_id.slice(-5)}` : null,
    disease: b.disease,
    case_classification: b.case_classification,
    age: b.age,
    sex: b.sex,
    nationality: b.nationality,
    onset_date: b.onset_date,
    diagnosis_date: b.diagnosis_date,
    notified_at: iso(b.notified_at),
    received_at: iso(b.received_at),
    facility: b.facility,
    facility_type: b.facility_type,
    lab_confirmed: b.lab_confirmed,
    admitted: b.admitted,
    outcome: null,
    registration_status,
    registered_at: regDone ? iso(b.reg_at) : null,
    investigation_status: isReg && b.inv_unknown ? 'unknown' : comp ? 'completed' : act ? 'in_progress' : 'not_started',
    first_action_at: act ? iso(b.action_at) : null,
    action_documentation: act ? 'documented' : 'no_documented',
    assigned_officer: regDone ? b.officer : null,
    assigned_unit: regDone ? b.unit : null,
    investigation_completed_at: comp ? iso(b.completed_at) : null,
    closed,
    closed_at: closed ? iso(b.closed_at) : null,
    outbreak_id: b.outbreak_id,
    district: 'Segamat',
    mukim: b.mukim,
    locality: b.locality,
    premise_category: b.premise_category,
    institution: b.institution,
    lat: b.lat,
    lng: b.lng,
    coord_source: b.coord_source,
    geocode_confidence: b.geocode_confidence,
    geocode_verified: b.geocode_verified,
    source: 'demo',
    first_seen_at: new Date(firstSeen.at).toISOString(),
    first_seen_sync_id: firstSeen.id,
    last_updated_at: new Date(Math.max(...touched)).toISOString(),
    probable_duplicate_of: b.probable_duplicate_of,
    local_fields: [],
    notes: []
  };
}

/** First synchronisation (scheduled slot or recorded run) that retrieved a record received at `ms`. */
export function firstSeenFor(ms: number, successTimes: { ms: number; id: string }[]): { at: number; id: string } {
  if (!successTimes.length || ms <= successTimes[0].ms - DAY * 7) {
    const t = nextSlotAfter(ms);
    return { at: t, id: `sch-${t}` };
  }
  let lo = 0;
  let hi = successTimes.length - 1;
  if (ms > successTimes[hi].ms) return { at: ms, id: 'pending' };
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (successTimes[mid].ms >= ms) hi = mid;
    else lo = mid + 1;
  }
  if (lo === 0 && successTimes[0].ms >= ms) {
    const t = nextSlotAfter(ms);
    if (t < successTimes[0].ms) return { at: t, id: `sch-${t}` };
  }
  return { at: successTimes[lo].ms, id: successTimes[lo].id };
}
