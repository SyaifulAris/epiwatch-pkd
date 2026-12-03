// Mode C — manual import of authorised exports (CSV / Excel / JSON) with column mapping, validation and duplicate detection.
import type { CaseClass, CaseRecord, ImportError, ImportPreview, InvStatus, RegStatus, Sex } from '../lib/types';
import { hashString } from '../lib/utils';

export interface FieldDef { key: string; label: string; required?: boolean; synonyms: string[] }
export const IMPORT_FIELDS: FieldDef[] = [
  { key: 'notification_id', label: 'ID notifikasi', required: true, synonyms: ['notification id', 'notification_id', 'id notifikasi', 'no notifikasi', 'no. notifikasi', 'notif id'] },
  { key: 'disease', label: 'Penyakit', required: true, synonyms: ['disease', 'penyakit', 'nama penyakit', 'diagnosis penyakit'] },
  { key: 'notified_at', label: 'Tarikh/masa notifikasi', required: true, synonyms: ['tarikh notifikasi', 'notification date', 'masa notifikasi', 'date notified', 'tarikh dan masa notifikasi', 'notified_at'] },
  { key: 'case_classification', label: 'Klasifikasi kes', synonyms: ['klasifikasi', 'klasifikasi kes', 'case classification', 'classification', 'status kes'] },
  { key: 'age', label: 'Umur', synonyms: ['umur', 'age'] },
  { key: 'sex', label: 'Jantina', synonyms: ['jantina', 'sex', 'gender'] },
  { key: 'nationality', label: 'Warganegara', synonyms: ['warganegara', 'kewarganegaraan', 'nationality'] },
  { key: 'onset_date', label: 'Tarikh onset', synonyms: ['tarikh onset', 'onset', 'date of onset', 'onset date', 'tarikh mula sakit'] },
  { key: 'diagnosis_date', label: 'Tarikh diagnosis', synonyms: ['tarikh diagnosis', 'diagnosis date', 'date of diagnosis'] },
  { key: 'received_at', label: 'Tarikh/masa diterima', synonyms: ['tarikh terima', 'tarikh diterima', 'date received', 'masa terima', 'received_at'] },
  { key: 'facility', label: 'Fasiliti pemberi notifikasi', synonyms: ['fasiliti', 'facility', 'notifying facility', 'fasiliti pemberi notifikasi'] },
  { key: 'lab_confirmed', label: 'Pengesahan makmal', synonyms: ['pengesahan makmal', 'lab confirmed', 'makmal', 'lab'] },
  { key: 'admitted', label: 'Dimasukkan wad', synonyms: ['dimasukkan wad', 'kemasukan wad', 'admitted', 'admission'] },
  { key: 'outcome', label: 'Hasil', synonyms: ['outcome', 'hasil', 'status akhir'] },
  { key: 'registration_status', label: 'Status pendaftaran', synonyms: ['status pendaftaran', 'status daftar', 'registration status'] },
  { key: 'registration_no', label: 'No. pendaftaran', synonyms: ['no pendaftaran', 'no daftar', 'no. daftar', 'registration no'] },
  { key: 'registered_at', label: 'Tarikh daftar', synonyms: ['tarikh daftar', 'tarikh pendaftaran', 'registration date'] },
  { key: 'investigation_status', label: 'Status siasatan', synonyms: ['status siasatan', 'investigation status'] },
  { key: 'first_action_at', label: 'Tindakan pertama', synonyms: ['tindakan pertama', 'tarikh tindakan', 'first action'] },
  { key: 'assigned_officer', label: 'Pegawai', synonyms: ['pegawai', 'pegawai bertugas', 'assigned officer', 'officer'] },
  { key: 'mukim', label: 'Mukim', synonyms: ['mukim', 'subdistrict'] },
  { key: 'locality', label: 'Lokaliti', synonyms: ['lokaliti', 'locality', 'kawasan'] },
  { key: 'premise_category', label: 'Kategori premis', synonyms: ['kategori premis', 'premis', 'premise category', 'premise'] },
  { key: 'institution', label: 'Institusi', synonyms: ['institusi', 'nama institusi', 'institution'] },
  { key: 'lat', label: 'Latitud', synonyms: ['latitud', 'latitude', 'lat'] },
  { key: 'lng', label: 'Longitud', synonyms: ['longitud', 'longitude', 'lng', 'lon', 'long'] }
];

// Direct identifiers are never imported, even if present in the source file.
const IDENTIFIER = /(^|\b)(nama( pesakit)?|name|ic|no\.? ?kp|mykad|kad pengenalan|passport|pasport|telefon|phone|tel|no\.? ?tel|alamat|address|e-?mel|email)(\b|$)/i;

const norm = (s: string) => s.toLowerCase().replace(/[_\s]+/g, ' ').replace(/[^a-z0-9 .\/]/g, '').trim();

export function autoMap(columns: string[]): Record<string, string | null> {
  const m: Record<string, string | null> = {};
  IMPORT_FIELDS.forEach((f) => {
    const hit = columns.find((c) => f.synonyms.includes(norm(c))) ?? columns.find((c) => f.synonyms.some((s) => s.length > 3 && norm(c).includes(s)));
    m[f.key] = hit ?? null;
  });
  return m;
}

const DISEASE_MAP: [RegExp, string][] = [
  [/deng|\bdf\b|\bdhf\b/i, 'DENGUE'], [/hfmd|tangan.*kaki|hand.*foot/i, 'HFMD'], [/keracunan|food ?poison|\bkrm\b/i, 'FOOD_POISONING'],
  [/tibi|\btb\b|tuberc|tuberk/i, 'TB'], [/campak|measles/i, 'MEASLES'], [/pertus|kokol/i, 'PERTUSSIS'], [/lepto/i, 'LEPTO'],
  [/malaria/i, 'MALARIA'], [/kolera|cholera/i, 'CHOLERA'], [/tifoid|typhoid|kepialu/i, 'TYPHOID'], [/difter|diphther/i, 'DIPHTHERIA'],
  [/rabies/i, 'RABIES'], [/hepatitis ?a\b|hep ?a\b/i, 'HEPA'], [/meningo/i, 'MENINGO'], [/\bafp\b|flaccid/i, 'AFP'], [/\bili\b|influenza/i, 'ILI_CLUSTER']
];
export function mapDisease(v: string): { code: string; matched: boolean } {
  for (const [re, code] of DISEASE_MAP) if (re.test(v)) return { code, matched: true };
  return { code: 'OTHER', matched: false };
}

export function parseDateTime(v: unknown): Date | null {
  if (v == null || v === '') return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  if (typeof v === 'number') {
    if (v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86400_000) - 8 * 3600_000); // Excel serial (KL)
    return null;
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) return new Date(`${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}T${(m[4] ?? '00').padStart(2, '0')}:${m[5] ?? '00'}:00+08:00`);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T](\d{1,2})[:.](\d{2}))?/);
  if (m) return new Date(`${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}T${(m[4] ?? '00').padStart(2, '0')}:${m[5] ?? '00'}:00+08:00`);
  return null;
}
const dateOnly = (v: unknown) => {
  const d = parseDateTime(v);
  return d ? new Date(d.getTime() + 8 * 3600_000).toISOString().slice(0, 10) : null;
};
const bool = (v: unknown): boolean | null => {
  const s = String(v ?? '').trim().toLowerCase();
  if (['ya', 'yes', 'y', '1', 'true', 'positif', 'positive'].includes(s)) return true;
  if (['tidak', 'no', 'n', '0', 'false', 'negatif', 'negative'].includes(s)) return false;
  return null;
};
const sex = (v: unknown): Sex => {
  const s = String(v ?? '').trim().toLowerCase();
  if (['l', 'lelaki', 'm', 'male'].includes(s)) return 'M';
  if (['p', 'perempuan', 'f', 'female'].includes(s)) return 'F';
  return 'U';
};
const klass = (v: unknown): CaseClass => {
  const s = String(v ?? '').toLowerCase();
  if (/sah|confirm/.test(s)) return 'confirmed';
  if (/mungkin|probab/.test(s)) return 'probable';
  if (/syak|suspect/.test(s)) return 'suspected';
  return s ? 'other' : 'unknown';
};
const regStatus = (v: unknown, mapped: boolean): RegStatus => {
  const s = String(v ?? '').toLowerCase();
  if (!mapped || !s) return 'unknown';
  if (/belum|pending/.test(s)) return 'pending';
  if (/ganda|duplic/.test(s)) return 'duplicate';
  if (/tolak|reject/.test(s)) return 'rejected';
  if (/rujuk|refer/.test(s)) return 'referred';
  if (/daftar|regist/.test(s)) return 'registered';
  return 'unknown';
};
const invStatus = (v: unknown, mapped: boolean): InvStatus => {
  const s = String(v ?? '').toLowerCase();
  if (!mapped || !s) return 'unknown';
  if (/selesai|complet/.test(s)) return 'completed';
  if (/berjalan|progress|sedang/.test(s)) return 'in_progress';
  if (/belum|not/.test(s)) return 'not_started';
  return 'unknown';
};

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',' || ch === ';' || ch === '\t') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export async function readTable(file: File): Promise<{ columns: string[]; rows: unknown[][] }> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xlsx')) {
    const { readSheet } = await import('read-excel-file/browser');
    const data = (await readSheet(file)) as unknown[][];
    return { columns: (data[0] ?? []).map((c) => String(c ?? '').trim()), rows: data.slice(1) };
  }
  const text = (await file.text()).replace(/^﻿/, '');
  if (name.endsWith('.json')) {
    const j = JSON.parse(text);
    const arr: Record<string, unknown>[] = Array.isArray(j) ? j : j.records ?? j.data ?? [];
    const columns = [...new Set(arr.flatMap((o) => Object.keys(o)))];
    return { columns, rows: arr.map((o) => columns.map((c) => o[c])) };
  }
  const rows = parseCsv(text);
  return { columns: (rows[0] ?? []).map((c) => c.trim()), rows: rows.slice(1) };
}

export function buildPreview(
  fileName: string,
  columns: string[],
  rows: unknown[][],
  mapping: Record<string, string | null>,
  existingIds: Set<string>,
  district = 'Segamat'
): ImportPreview {
  const idx = (k: string) => (mapping[k] ? columns.indexOf(mapping[k]!) : -1);
  const mappedCols = new Set(Object.values(mapping).filter(Boolean) as string[]);
  const ignored = columns.filter((c) => !mappedCols.has(c) && IDENTIFIER.test(c));
  const errors: ImportError[] = [];
  const records: CaseRecord[] = [];
  const seen = new Set<string>();
  let dupFile = 0;
  let dupExisting = 0;
  const nowIso = new Date().toISOString();
  rows.forEach((row, i) => {
    const get = (k: string) => (idx(k) >= 0 ? row[idx(k)] : null);
    const rowNo = i + 2;
    const nid = String(get('notification_id') ?? '').trim();
    const dRaw = String(get('disease') ?? '').trim();
    const notified = parseDateTime(get('notified_at'));
    if (!nid) errors.push({ row: rowNo, field: 'notification_id', message: 'ID notifikasi tiada — baris diabaikan' });
    if (!dRaw) errors.push({ row: rowNo, field: 'disease', message: 'Penyakit tiada — baris diabaikan' });
    if (!notified) errors.push({ row: rowNo, field: 'notified_at', message: 'Tarikh notifikasi tidak sah/tiada (direkod sebagai tidak diketahui)' });
    if (!nid || !dRaw) return;
    if (seen.has(nid)) { dupFile++; errors.push({ row: rowNo, field: 'notification_id', message: 'ID berganda dalam fail — baris kedua diabaikan' }); return; }
    seen.add(nid);
    if (existingIds.has(nid)) dupExisting++;
    const dm = mapDisease(dRaw);
    if (!dm.matched) errors.push({ row: rowNo, field: 'disease', message: `"${dRaw}" tidak dikenali — dipetakan sebagai "Penyakit berjangkit lain" untuk semakan` });
    const lat = get('lat') != null && get('lat') !== '' ? Number(get('lat')) : null;
    const lng = get('lng') != null && get('lng') !== '' ? Number(get('lng')) : null;
    if ((lat != null && !isFinite(lat)) || (lng != null && !isFinite(lng))) errors.push({ row: rowNo, field: 'lat/lng', message: 'Koordinat tidak sah — akan ditanda untuk verifikasi' });
    const received = parseDateTime(get('received_at')) ?? notified;
    const reg = parseDateTime(get('registered_at'));
    const act = parseDateTime(get('first_action_at'));
    const rs = regStatus(get('registration_status'), idx('registration_status') >= 0);
    const is = invStatus(get('investigation_status'), idx('investigation_status') >= 0);
    const ageN = get('age') != null && get('age') !== '' ? Number(get('age')) : null;
    records.push({
      id: `imp-${hashString(nid).toString(36)}`,
      notification_id: nid,
      case_ref: `IMP-${hashString(nid).toString(36).toUpperCase().slice(0, 7)}`,
      registration_no: (get('registration_no') as string) || null,
      disease: dm.code,
      case_classification: klass(get('case_classification')),
      age: ageN != null && isFinite(ageN) ? ageN : null,
      sex: sex(get('sex')),
      nationality: (get('nationality') as string) || null,
      onset_date: dateOnly(get('onset_date')),
      diagnosis_date: dateOnly(get('diagnosis_date')),
      notified_at: notified ? notified.toISOString() : null,
      received_at: received ? received.toISOString() : null,
      facility: (get('facility') as string) || null,
      facility_type: null,
      lab_confirmed: bool(get('lab_confirmed')),
      admitted: bool(get('admitted')),
      outcome: (get('outcome') as string) || null,
      registration_status: rs,
      registered_at: reg ? reg.toISOString() : null,
      investigation_status: is,
      first_action_at: act ? act.toISOString() : null,
      action_documentation: act ? 'documented' : 'no_documented',
      assigned_officer: (get('assigned_officer') as string) || null,
      assigned_unit: null,
      investigation_completed_at: null,
      closed: false,
      closed_at: null,
      outbreak_id: null,
      district,
      mukim: (get('mukim') as string) || null,
      locality: (get('locality') as string) || null,
      premise_category: (get('premise_category') as string) || null,
      institution: (get('institution') as string) || null,
      lat: lat != null && isFinite(lat) ? lat : null,
      lng: lng != null && isFinite(lng) ? lng : null,
      coord_source: lat != null && lng != null ? 'source_gps' : null,
      geocode_confidence: null,
      geocode_verified: false,
      source: 'import',
      first_seen_at: nowIso,
      first_seen_sync_id: 'import',
      last_updated_at: nowIso,
      probable_duplicate_of: null,
      local_fields: [],
      notes: []
    });
  });
  return {
    file_name: fileName,
    columns,
    mapping,
    ignored_identifier_columns: ignored,
    total: rows.length,
    valid: records.length,
    errors,
    duplicates_in_file: dupFile,
    duplicates_existing: dupExisting,
    sample: records.slice(0, 15),
    records
  };
}
