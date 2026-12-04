// Mode C — manual import of authorised exports (CSV / Excel / JSON) with column mapping, validation and duplicate detection.
// Recognises the eNotifikasi "Muat Turun Fail" export directly (.xls BIFF8, column codes such as NofNo, DiagTypCd, RsdLatitud).
import type { CaseClass, CaseRecord, ImportError, ImportPreview, InvStatus, RegStatus, Sex } from '../lib/types';
import { hashString } from '../lib/utils';
import { readXls } from './xls';

export interface FieldDef { key: string; label: string; required?: boolean; synonyms: string[] }
export const IMPORT_FIELDS: FieldDef[] = [
  { key: 'notification_id', label: 'ID notifikasi', required: true, synonyms: ['notification id', 'notification_id', 'id notifikasi', 'no notifikasi', 'no. notifikasi', 'notif id', 'no. rujukan notifikasi', 'no rujukan', 'no. rujukan', 'nombor notifikasi', 'id kes', 'no. kes', 'no kes', 'nofno', 'notifikasi no', 'no. notifikasi eNotifikasi'] },
  { key: 'disease', label: 'Penyakit', required: true, synonyms: ['disease', 'penyakit', 'nama penyakit', 'diagnosis penyakit', 'jenis penyakit', 'diagnosis', 'diagtypcd'] },
  { key: 'sub_disease', label: 'Sub diagnosis', synonyms: ['sub diagnosis', 'subdiagnosis', 'sub diagnosa', 'diagsubtypcd'] },
  { key: 'icd10', label: 'Kod ICD-10', synonyms: ['icdcd1', 'icd10', 'kod icd', 'icd'] },
  { key: 'notified_at', label: 'Tarikh/masa notifikasi', required: true, synonyms: ['tarikh notifikasi', 'notification date', 'masa notifikasi', 'date notified', 'tarikh dan masa notifikasi', 'notified_at', 'tarikh/masa notifikasi', 'tkh notifikasi', 'tarikh notifikasi dibuat', 'tarikh lapor', 'tarikh laporan', 'nofdt'] },
  { key: 'case_classification', label: 'Klasifikasi kes', synonyms: ['klasifikasi', 'klasifikasi kes', 'case classification', 'classification', 'status kes', 'diagst', 'status diagnosis'] },
  { key: 'age', label: 'Umur', synonyms: ['umur', 'age', 'ageinyr', 'umur tahun'] },
  { key: 'sex', label: 'Jantina', synonyms: ['jantina', 'sex', 'gender', 'gdr'] },
  { key: 'nationality', label: 'Warganegara', synonyms: ['warganegara', 'kewarganegaraan', 'nationality', 'resdnst', 'status kewarganegaraan'] },
  { key: 'onset_date', label: 'Tarikh onset', synonyms: ['tarikh onset', 'onset', 'date of onset', 'onset date', 'tarikh mula sakit', 'diagonsetdt'] },
  { key: 'diagnosis_date', label: 'Tarikh diagnosis', synonyms: ['tarikh diagnosis', 'diagnosis date', 'date of diagnosis', 'diagdt'] },
  { key: 'received_at', label: 'Tarikh/masa diterima', synonyms: ['tarikh terima', 'tarikh diterima', 'date received', 'masa terima', 'received_at', 'tarikh terima notifikasi', 'nofformrecvdt', 'tkh terima notifikasi', 'tkh terima'] },
  { key: 'facility', label: 'Fasiliti pemberi notifikasi', synonyms: ['fasiliti', 'facility', 'notifying facility', 'fasiliti pemberi notifikasi', 'nama fasiliti', 'fasiliti notifikasi', 'hospital/klinik', 'tempat notifikasi', 'faccd', 'kemudahan kesihatan'] },
  { key: 'facility_type', label: 'Jenis fasiliti', synonyms: ['jenis kemudahan kesihatan', 'jenis fasiliti', 'facility type', 'faccls'] },
  { key: 'lab_confirmed', label: 'Pengesahan makmal', synonyms: ['pengesahan makmal', 'lab confirmed', 'makmal', 'lab'] },
  { key: 'admitted', label: 'Dimasukkan wad', synonyms: ['dimasukkan wad', 'kemasukan wad', 'admitted', 'admission', 'patadmdt', 'tarikh masuk hospital/rawatan', 'tarikh masuk hospital', 'tarikh masuk wad'] },
  { key: 'outcome', label: 'Hasil', synonyms: ['outcome', 'hasil', 'status akhir', 'patst', 'status pesakit'] },
  { key: 'registration_status', label: 'Status pendaftaran', synonyms: ['status pendaftaran', 'status daftar', 'registration status', 'nofst', 'jenis tindakan', 'status notifikasi', 'notifikasi status'] },
  { key: 'registration_no', label: 'No. pendaftaran', synonyms: ['no pendaftaran', 'no daftar', 'no. daftar', 'registration no'] },
  { key: 'registered_at', label: 'Tarikh daftar', synonyms: ['tarikh daftar', 'tarikh pendaftaran', 'registration date', 'regdt', 'tarikh daftar kes', 'tkh daftar', 'tkh daftar kes'] },
  { key: 'investigation_status', label: 'Status siasatan', synonyms: ['status siasatan', 'investigation status'] },
  { key: 'first_action_at', label: 'Tindakan pertama', synonyms: ['tindakan pertama', 'tarikh tindakan', 'first action', 'regnofdt', 'tarikh daftar notifikasi', 'tkh daftar notifikasi'] },
  { key: 'assigned_officer', label: 'Pegawai', synonyms: ['pegawai', 'pegawai bertugas', 'assigned officer', 'officer'] },
  { key: 'district', label: 'Daerah', synonyms: ['daerah', 'district', 'pkd', 'daerah kesihatan'] },
  { key: 'mukim', label: 'Mukim', synonyms: ['mukim', 'subdistrict', 'rsdmukimcd', 'mukim/zon', 'mukim zon'] },
  { key: 'locality', label: 'Lokaliti', synonyms: ['lokaliti', 'locality', 'kawasan', 'rsdlokalcd'] },
  { key: 'premise_category', label: 'Kategori premis', synonyms: ['kategori premis', 'premis', 'premise category', 'premise'] },
  { key: 'institution', label: 'Institusi', synonyms: ['institusi', 'nama institusi', 'institution'] },
  { key: 'lat', label: 'Latitud', synonyms: ['latitud', 'latitude', 'lat', 'rsdlatitud', 'latitude rso'] },
  { key: 'lng', label: 'Longitud', synonyms: ['longitud', 'longitude', 'lng', 'lon', 'long', 'rsdlngitud', 'longitude rso'] },
  { key: 'coordinates', label: 'Koordinat GPS (lat, lng dalam satu lajur)', synonyms: ['koordinat', 'coordinates', 'gps', 'koordinat gps', 'lokasi gps', 'latlong', 'lat long', 'lat/long'] }
];

// Direct identifiers are never imported, even if present in the source file.
const IDENTIFIER = /(^|\b)(nama( pesakit)?|name|ic|no\.? ?kp|mykad|kad pengenalan|passport|pasport|telefon|phone|tel|no\.? ?tel|alamat|address|e-?mel|email)(\b|$)/i;

const norm = (s: string) => s.toLowerCase().replace(/[_\s]+/g, ' ').replace(/[^a-z0-9 .\/]/g, '').trim();

/** Exports often start with title rows; pick the row (within the first 20) that best matches known column names. */
export function detectHeader(rows: unknown[][]): number {
  let best = 0, bestScore = -1;
  rows.slice(0, 20).forEach((r, i) => {
    const cells = r.map((c) => norm(String(c ?? ''))).filter(Boolean);
    if (cells.length < 2) return;
    const score = cells.filter((c) => IMPORT_FIELDS.some((f) => f.synonyms.includes(c) || f.synonyms.some((s) => s.length > 3 && c.includes(s)))).length;
    if (score > bestScore) { bestScore = score; best = i; }
  });
  return bestScore >= 2 ? best : 0;
}

export function autoMap(columns: string[]): Record<string, string | null> {
  const m: Record<string, string | null> = {};
  const used = new Set<string>();
  // exact matches first, then partial matches, never re-using a column and never mapping a direct identifier column
  IMPORT_FIELDS.forEach((f) => {
    const hit = columns.find((c) => !used.has(c) && f.synonyms.includes(norm(c)));
    if (hit) used.add(hit);
    m[f.key] = hit ?? null;
  });
  IMPORT_FIELDS.forEach((f) => {
    if (m[f.key]) return;
    const hit = columns.find((c) => !used.has(c) && !IDENTIFIER.test(c) && f.synonyms.some((s) => s.length > 3 && norm(c).includes(s)));
    if (hit) used.add(hit);
    m[f.key] = hit ?? null;
  });
  return m;
}

const DISEASE_MAP: [RegExp, string][] = [
  [/deng|\bdf\b|\bdhf\b/i, 'DENGUE'], [/hfmd|tangan.*kaki|hand.*foot/i, 'HFMD'], [/keracunan|food ?poison|\bkrm\b/i, 'FOOD_POISONING'],
  [/tibi|\btb\b|tuberc|tuberk/i, 'TB'], [/campak|measles/i, 'MEASLES'], [/pertus|kokol/i, 'PERTUSSIS'], [/lepto/i, 'LEPTO'],
  [/malaria/i, 'MALARIA'], [/kolera|cholera/i, 'CHOLERA'], [/tifoid|typhoid|kepialu/i, 'TYPHOID'], [/difter|diphther/i, 'DIPHTHERIA'],
  [/rabies/i, 'RABIES'], [/hepatitis ?a\b|hep ?a\b/i, 'HEPA'], [/hepatitis|\bhep ?[bc]\b/i, 'VIRAL_HEPATITIS'], [/meningo/i, 'MENINGO'], [/\bafp\b|flaccid/i, 'AFP'],
  [/covid|sars-?cov-?2/i, 'COVID19'], [/\bmers\b|mers-?cov/i, 'MERS_COV'], [/avian|selesema burung|\bh5n\d|\bh7n\d/i, 'AVIAN_INFLUENZA'],
  [/\bhiv\b|\baids\b/i, 'HIV'], [/gonor/i, 'GONORRHOEA'], [/syphil|sifilis/i, 'SYPHILIS'], [/chancroid|cankroid/i, 'CHANCROID'],
  [/disentri|dysent/i, 'DYSENTERY'], [/kusta|lepros/i, 'LEPROSY'], [/typhus|tifus/i, 'TYPHUS'], [/chikungunya|cikungunya/i, 'CHIKUNGUNYA'],
  [/\bili\b|influenza/i, 'ILI_CLUSTER']
];
// ICD-10 (3-character category, or 4 for HFMD) -> EpiWatch disease code
const ICD_MAP: [RegExp, string][] = [
  [/^A9[017]/, 'DENGUE'], [/^B084/, 'HFMD'], [/^(A05|T6[12])/, 'FOOD_POISONING'], [/^A1[5-9]/, 'TB'], [/^B05/, 'MEASLES'], [/^A37/, 'PERTUSSIS'],
  [/^A27/, 'LEPTO'], [/^B5[0-4]/, 'MALARIA'], [/^A00/, 'CHOLERA'], [/^A01/, 'TYPHOID'], [/^A36/, 'DIPHTHERIA'], [/^A82/, 'RABIES'], [/^B15/, 'HEPA'],
  [/^A39/, 'MENINGO'], [/^A80/, 'AFP'], [/^B1[6-9]/, 'VIRAL_HEPATITIS'], [/^U07/, 'COVID19'], [/^B2[0-4]/, 'HIV'], [/^A54/, 'GONORRHOEA'],
  [/^A5[0-3]/, 'SYPHILIS'], [/^A57/, 'CHANCROID'], [/^A0[36]/, 'DYSENTERY'], [/^A30/, 'LEPROSY'], [/^A7[5-9]/, 'TYPHUS'], [/^A920/, 'CHIKUNGUNYA'],
  [/^J09/, 'AVIAN_INFLUENZA'], [/^J1[01]/, 'ILI_CLUSTER']
];
export function mapDisease(v: string): { code: string; matched: boolean } {
  const icd = v.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^[A-Z]\d{2}/.test(icd)) for (const [re, code] of ICD_MAP) if (re.test(icd)) return { code, matched: true };
  for (const [re, code] of DISEASE_MAP) if (re.test(v)) return { code, matched: true };
  return { code: 'OTHER', matched: false };
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mac: 3, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, ogo: 8, ogos: 8, aug: 8, sep: 9, sept: 9, okt: 10, oct: 10, nov: 11, dis: 12, dec: 12 };
const klIso = (y: number, mo: number, d: number, h = 0, mi = 0) => {
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && h >= 0 && h < 24 && mi >= 0 && mi < 60)) return null;
  const dt = new Date(`${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:00+08:00`);
  // reject impossible calendar dates (e.g. 31/02) instead of letting them roll over
  return isNaN(dt.getTime()) || new Date(dt.getTime() + 8 * 3600_000).getUTCDate() !== d ? null : dt;
};
const hour12 = (h: number, ap?: string) => (!ap ? h : /p/i.test(ap) ? (h % 12) + 12 : h % 12);

export function parseDateTime(v: unknown): Date | null {
  if (v == null || v === '') return null;
  // Spreadsheet readers return the cell's wall-clock time as UTC; eNotifikasi times are Malaysia time (UTC+8).
  if (v instanceof Date) return isNaN(v.getTime()) ? null : new Date(v.getTime() - 8 * 3600_000);
  if (typeof v === 'number') {
    if (v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86400_000) - 8 * 3600_000); // Excel serial (KL)
    return null;
  }
  const s = String(v).trim();
  const t = '(?:[ T,]+(\\d{1,2})[:.](\\d{2})(?:[:.]\\d{2})?\\s*([AaPp]\\.?[Mm]\\.?)?)?';
  let m = s.match(new RegExp(`^(\\d{4})-(\\d{1,2})-(\\d{1,2})${t}`));
  if (m) return klIso(+m[1], +m[2], +m[3], hour12(+(m[4] ?? 0), m[6]), +(m[5] ?? 0));
  m = s.match(new RegExp(`^(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{4})${t}`));
  if (m) return klIso(+m[3], +m[2], +m[1], hour12(+(m[4] ?? 0), m[6]), +(m[5] ?? 0));
  m = s.match(new RegExp(`^(\\d{1,2})[ /.-]([A-Za-z]{3,5})[a-z]*[ /.-](\\d{4})${t}`));
  if (m && MONTHS[m[2].toLowerCase()]) return klIso(+m[3], MONTHS[m[2].toLowerCase()], +m[1], hour12(+(m[4] ?? 0), m[6]), +(m[5] ?? 0));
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
  // eNotifikasi "Status Diagnosis": Klinikal, Epid Link
  if (/klinikal|clinical/.test(s)) return 'clinical';
  if (/epid|epi ?link|pautan epidemiologi/.test(s)) return 'epi_linked';
  return s ? 'other' : 'unknown';
};
export const regStatus = (v: unknown, mapped: boolean): RegStatus => {
  const s = String(v ?? '').toLowerCase().trim();
  if (!mapped || !s) return 'unknown';
  if (/ganda|duplic/.test(s)) return 'duplicate';
  // eNotifikasi codes: IGN = abai, CNL = batal daftar kes, REG = daftar kes, NOF = notifikasi didaftar (kes belum didaftar)
  if (/^(ign|cnl)$/.test(s)) return 'rejected';
  if (s === 'reg') return 'registered';
  if (s === 'nof') return 'pending';
  if (/tolak|reject|abai|bukan kes|not a case|tidak (di)?daftar|tidak sah|invalid|batal|cancel/.test(s)) return 'rejected';
  // eNotifikasi "Notifikasi Status": "Daftar Notifikasi" = notification accepted by the PKD, case not yet registered
  if (/daftar notifikasi|notifikasi didaftar/.test(s)) return 'pending';
  if (/rujuk|refer|pindah|transfer/.test(s)) return 'referred';
  if (/belum|pending|menunggu|baharu|baru|\bnew\b|draf|draft/.test(s)) return 'pending';
  if (/daftar|regist|sah/.test(s)) return 'registered';
  return 'unknown';
};
export const invStatus = (v: unknown, mapped: boolean): InvStatus => {
  const s = String(v ?? '').toLowerCase().trim();
  if (!mapped || !s) return 'unknown';
  if (/belum|tidak|not started|\bnot\b|pending|menunggu/.test(s)) return 'not_started';
  if (/selesai|complet|tutup|closed|siap/.test(s)) return 'completed';
  if (/berjalan|progress|sedang|dalam|ongoing|siasat/.test(s)) return 'in_progress';
  return 'unknown';
};
// Upper-case exports are tidied for display and grouping ("KG. PAYA JAKAS" -> "Kg. Paya Jakas").
const tidy = (v: unknown): string | null => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (!s || s === '-' || /^(n\/?a|tiada|null)$/i.test(s)) return null;
  return s === s.toUpperCase() && /[A-Z]/.test(s) ? s.toLowerCase().replace(/(^|[\s(/.-])([a-z])/g, (_, p, c) => p + c.toUpperCase()) : s;
};
const mukimName = (v: unknown) => {
  const t = tidy(v);
  return t ? t.replace(/^Sg\.?\s+/i, 'Sungai ').replace(/^Bt\.?\s+/i, 'Batu ').replace(/^Kg\.?\s+/i, 'Kampung ') : null;
};
const parseCoords = (v: unknown): [number, number] | null => {
  const m = String(v ?? '').match(/(-?\d{1,3}\.\d+)\s*[,; ]\s*(-?\d{1,3}\.\d+)/);
  if (!m) return null;
  const a = Number(m[1]), b = Number(m[2]);
  return Math.abs(a) <= 90 && Math.abs(b) > 90 ? [a, b] : Math.abs(b) <= 90 && Math.abs(a) > 90 ? [b, a] : [a, b];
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

// Many web systems export "Excel" as an HTML table saved with an .xls extension; read the largest table.
function parseHtmlTable(html: string): string[][] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const tables = [...doc.querySelectorAll('table')].filter((t) => !t.querySelector('table'));
  const t = tables.sort((a, b) => b.rows.length - a.rows.length)[0];
  if (!t) return [];
  return [...t.rows].map((r) => [...r.cells].map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim()));
}
const withHeader = (data: unknown[][]) => {
  const h = detectHeader(data);
  return { columns: (data[h] ?? []).map((c) => String(c ?? '').trim()), rows: data.slice(h + 1).filter((r) => r.some((c) => String(c ?? '').trim() !== '')) };
};

export async function readTable(file: File): Promise<{ columns: string[]; rows: unknown[][] }> {
  const name = file.name.toLowerCase();
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const isZip = head[0] === 0x50 && head[1] === 0x4b;
  const isOle = head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0;
  if (isZip || name.endsWith('.xlsx')) {
    const { readSheet } = await import('read-excel-file/browser');
    return withHeader((await readSheet(file)) as unknown[][]);
  }
  if (isOle) {
    try {
      return withHeader(readXls(await file.arrayBuffer()));
    } catch (e) {
      throw new Error(`Fail .xls tidak dapat dibaca (${(e as Error).message}). Buka fail dalam Excel dan "Save As" .xlsx atau CSV, kemudian muat naik semula.`);
    }
  }
  const text = (await file.text()).replace(/^﻿/, '');
  if (name.endsWith('.json') || /^\s*[[{]/.test(text)) {
    const j = JSON.parse(text);
    const arr: Record<string, unknown>[] = Array.isArray(j) ? j : j.records ?? j.data ?? [];
    const columns = [...new Set(arr.flatMap((o) => Object.keys(o)))];
    return { columns, rows: arr.map((o) => columns.map((c) => o[c])) };
  }
  if (/<table[\s>]/i.test(text)) return withHeader(parseHtmlTable(text));
  return withHeader(parseCsv(text));
}

const SUMMARY_HIDDEN = new Set(['notification_id', 'registration_no', 'lat', 'lng', 'coordinates', 'locality', 'institution', 'premise_category', 'assigned_officer', 'age',
  'notified_at', 'received_at', 'onset_date', 'diagnosis_date', 'registered_at', 'first_action_at', 'admitted']);
export interface ColumnSummary { column: string; filled: number; distinct: number; values: [string, number][] | null }
export type PreviewWithSummary = ImportPreview & { column_summary?: ColumnSummary[] };

export function buildPreview(
  fileName: string,
  columns: string[],
  rows: unknown[][],
  mapping: Record<string, string | null>,
  existingIds: Set<string>,
  district = 'Segamat'
): PreviewWithSummary {
  const idx = (k: string) => (mapping[k] ? columns.indexOf(mapping[k]!) : -1);
  const mappedCols = new Set(Object.values(mapping).filter(Boolean) as string[]);
  const ignored = columns.filter((c) => !mappedCols.has(c) && IDENTIFIER.test(c));
  const errors: ImportError[] = [];
  const records: CaseRecord[] = [];
  const seen = new Set<string>();
  let dupFile = 0;
  let dupExisting = 0;
  let otherDistrict = 0;
  const nowIso = new Date().toISOString();
  rows.forEach((row, i) => {
    const get = (k: string) => (idx(k) >= 0 ? row[idx(k)] : null);
    const rowNo = i + 2;
    const nid = String(get('notification_id') ?? '').trim();
    const icdRaw = String(get('icd10') ?? '').trim();
    const dRaw = String(get('disease') ?? '').trim() || icdRaw;
    const notified = parseDateTime(get('notified_at'));
    if (!nid) errors.push({ row: rowNo, field: 'notification_id', message: 'ID notifikasi tiada — baris diabaikan' });
    if (!dRaw) errors.push({ row: rowNo, field: 'disease', message: 'Penyakit tiada — baris diabaikan' });
    if (!notified) errors.push({ row: rowNo, field: 'notified_at', message: 'Tarikh notifikasi tidak sah/tiada (direkod sebagai tidak diketahui)' });
    if (!nid || !dRaw) return;
    const dist = tidy(get('district'));
    // only a district NAME can exclude a row; numeric district codes are left to the export's own filter
    if (dist && /[a-z]/i.test(dist) && !dist.toLowerCase().includes(district.toLowerCase())) { otherDistrict++; return; }
    if (seen.has(nid)) { dupFile++; errors.push({ row: rowNo, field: 'notification_id', message: 'ID berganda dalam fail — baris kedua diabaikan' }); return; }
    seen.add(nid);
    if (existingIds.has(nid)) dupExisting++;
    // a recognised sub-diagnosis is more specific (VIRAL HEPATITIS + ACUTE HEPATITIS A -> Hepatitis A)
    const subRaw = String(get('sub_disease') ?? '').trim();
    const sub = subRaw ? mapDisease(subRaw) : null;
    let dm = sub?.matched ? sub : mapDisease(dRaw);
    if (!dm.matched && icdRaw && icdRaw !== dRaw) dm = mapDisease(icdRaw);
    if (!dm.matched) errors.push({ row: rowNo, field: 'disease', message: `"${dRaw}" tidak dikenali — dipetakan sebagai "Penyakit berjangkit lain" untuk semakan` });
    const pair = parseCoords(get('coordinates'));
    let lat = get('lat') != null && get('lat') !== '' ? Number(String(get('lat')).replace(',', '.')) : null;
    let lng = get('lng') != null && get('lng') !== '' ? Number(String(get('lng')).replace(',', '.')) : null;
    if ((lat == null || lng == null) && pair) [lat, lng] = pair;
    if ((lat != null && !isFinite(lat)) || (lng != null && !isFinite(lng))) errors.push({ row: rowNo, field: 'lat/lng', message: 'Koordinat tidak sah — akan ditanda untuk verifikasi' });
    const received = parseDateTime(get('received_at')) ?? notified;
    const reg = parseDateTime(get('registered_at'));
    const act = parseDateTime(get('first_action_at'));
    let rs = regStatus(get('registration_status'), idx('registration_status') >= 0);
    const regNo = tidy(get('registration_no'));
    // no status column: a registration number / date means registered, otherwise awaiting registration
    if (rs === 'unknown' && idx('registration_status') < 0 && (idx('registration_no') >= 0 || idx('registered_at') >= 0)) rs = regNo || reg ? 'registered' : 'pending';
    const is = invStatus(get('investigation_status'), idx('investigation_status') >= 0);
    // eNotifikasi has no investigation-status column: any PKD decision on the notification (register / ignore / cancel / refer) counts as action
    const decided = idx('investigation_status') < 0 && (['registered', 'rejected', 'referred', 'duplicate'].includes(rs) || /^nof$|daftar notifikasi|notifikasi didaftar/i.test(String(get('registration_status') ?? '').trim()));
    const acted = !!act || is === 'in_progress' || is === 'completed' || decided;
    const admRaw = get('admitted');
    const clsRaw = String(get('case_classification') ?? '').trim();
    // no lab column: lab confirmation is read from the case classification ("Disahkan Positif Makmal")
    const lab = idx('lab_confirmed') >= 0 ? bool(get('lab_confirmed')) : clsRaw ? /makmal|lab/i.test(clsRaw) : null;
    const ageN = get('age') != null && get('age') !== '' ? Number(get('age')) : null;
    records.push({
      id: `imp-${hashString(nid).toString(36)}`,
      notification_id: nid,
      case_ref: `IMP-${hashString(nid).toString(36).toUpperCase().slice(0, 7)}`,
      registration_no: regNo,
      disease: dm.code,
      case_classification: klass(clsRaw),
      age: ageN != null && isFinite(ageN) ? ageN : null,
      sex: sex(get('sex')),
      nationality: tidy(get('nationality')),
      onset_date: dateOnly(get('onset_date')),
      diagnosis_date: dateOnly(get('diagnosis_date')),
      notified_at: notified ? notified.toISOString() : null,
      received_at: received ? received.toISOString() : null,
      facility: tidy(get('facility')),
      facility_type: tidy(get('facility_type')),
      lab_confirmed: lab,
      admitted: bool(admRaw) ?? (parseDateTime(admRaw) ? true : null),
      outcome: tidy(get('outcome')),
      registration_status: rs,
      registered_at: reg ? reg.toISOString() : null,
      investigation_status: is,
      first_action_at: act ? act.toISOString() : null,
      action_documentation: acted ? 'documented' : 'no_documented',
      assigned_officer: tidy(get('assigned_officer')),
      assigned_unit: null,
      investigation_completed_at: is === 'completed' ? (act ? act.toISOString() : null) : null,
      closed: false,
      closed_at: null,
      outbreak_id: null,
      district,
      mukim: mukimName(get('mukim')),
      locality: tidy(get('locality')),
      premise_category: tidy(get('premise_category')),
      institution: tidy(get('institution')),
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
  if (otherDistrict) errors.unshift({ row: 0, field: 'district', message: `${otherDistrict} rekod daerah lain diabaikan (hanya ${district})` });
  // Aggregate view of low-cardinality columns (status codes etc.) so mappings can be checked without opening patient rows.
  // Values are listed only for categorical columns (status codes, sex, disease ...). Never for identifiers, places, ages,
  // dates or other numeric columns, so that a column with few filled cells cannot expose an individual's data.
  const keyOf = new Map(Object.entries(mapping).filter(([, c]) => c).map(([k, c]) => [c as string, k]));
  const column_summary = columns.map((c, ci) => {
    const counts = new Map<string, number>();
    let numeric = 0;
    rows.forEach((r) => {
      const raw = r[ci];
      const v = String(raw ?? '').trim();
      if (!v) return;
      if (raw instanceof Date || typeof raw === 'number' || /^[-+]?\d[\d.,:/\s-]*$/.test(v)) numeric++;
      counts.set(v, (counts.get(v) ?? 0) + 1);
    });
    const filled = [...counts.values()].reduce((a, b) => a + b, 0);
    const hidden = (!mappedCols.has(c) && IDENTIFIER.test(c)) || SUMMARY_HIDDEN.has(keyOf.get(c) ?? '') || numeric * 2 > filled;
    return { column: c, filled, distinct: counts.size, values: !hidden && counts.size <= 25 ? [...counts.entries()].sort((a, b) => b[1] - a[1]) : null } as ColumnSummary;
  });
  return {
    column_summary,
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
