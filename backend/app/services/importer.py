"""Mode C — manual import of authorised exports (.xlsx / .csv / .json): column mapping, validation,
duplicate detection and preview. Direct identifiers are ignored and never stored."""
import csv
import io
import json
import re
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser

KL = timezone(timedelta(hours=8))
FIELDS = [
    ("notification_id", "ID notifikasi", True, ["notification id", "notification_id", "id notifikasi", "no notifikasi", "no. notifikasi", "notif id", "no. rujukan notifikasi", "no rujukan", "no. rujukan", "nombor notifikasi", "id kes", "no. kes", "no kes", "nofno", "notifikasi no"]),
    ("disease", "Penyakit", True, ["disease", "penyakit", "nama penyakit", "diagnosis penyakit", "jenis penyakit", "diagnosis", "diagtypcd"]),
    ("sub_disease", "Sub diagnosis", False, ["sub diagnosis", "subdiagnosis", "sub diagnosa", "diagsubtypcd"]),
    ("icd10", "Kod ICD-10", False, ["icdcd1", "icd10", "kod icd", "icd"]),
    ("notified_at", "Tarikh/masa notifikasi", True, ["tarikh notifikasi", "notification date", "masa notifikasi", "date notified", "notified_at", "tarikh dan masa notifikasi", "tarikh/masa notifikasi", "tkh notifikasi", "tarikh lapor", "tarikh laporan", "nofdt"]),
    ("case_classification", "Klasifikasi kes", False, ["klasifikasi", "klasifikasi kes", "case classification", "classification", "status kes", "diagst", "status diagnosis"]),
    ("age", "Umur", False, ["umur", "age", "ageinyr", "umur tahun"]),
    ("sex", "Jantina", False, ["jantina", "sex", "gender", "gdr"]),
    ("nationality", "Warganegara", False, ["warganegara", "kewarganegaraan", "nationality", "resdnst", "status kewarganegaraan"]),
    ("onset_date", "Tarikh onset", False, ["tarikh onset", "onset", "date of onset", "onset date", "tarikh mula sakit", "diagonsetdt"]),
    ("diagnosis_date", "Tarikh diagnosis", False, ["tarikh diagnosis", "diagnosis date", "date of diagnosis", "diagdt"]),
    ("received_at", "Tarikh/masa diterima", False, ["tarikh terima", "tarikh diterima", "date received", "masa terima", "received_at", "nofformrecvdt", "tarikh terima notifikasi", "tkh terima notifikasi", "tkh terima"]),
    ("facility", "Fasiliti", False, ["fasiliti", "facility", "notifying facility", "fasiliti pemberi notifikasi", "nama fasiliti", "fasiliti notifikasi", "hospital/klinik", "faccd", "kemudahan kesihatan"]),
    ("facility_type", "Jenis fasiliti", False, ["jenis kemudahan kesihatan", "jenis fasiliti", "facility type", "faccls"]),
    ("lab_confirmed", "Pengesahan makmal", False, ["pengesahan makmal", "lab confirmed", "makmal", "lab"]),
    ("admitted", "Dimasukkan wad", False, ["dimasukkan wad", "kemasukan wad", "admitted", "admission", "patadmdt", "tarikh masuk hospital/rawatan", "tarikh masuk hospital", "tarikh masuk wad"]),
    ("outcome", "Hasil", False, ["outcome", "hasil", "status akhir", "patst", "status pesakit"]),
    ("registration_status", "Status pendaftaran", False, ["status pendaftaran", "status daftar", "registration status", "nofst", "jenis tindakan", "status notifikasi", "notifikasi status"]),
    ("registration_no", "No. pendaftaran", False, ["no pendaftaran", "no daftar", "no. daftar", "registration no"]),
    ("registered_at", "Tarikh daftar", False, ["tarikh daftar", "tarikh pendaftaran", "registration date", "regdt", "tarikh daftar kes", "tkh daftar", "tkh daftar kes"]),
    ("investigation_status", "Status siasatan", False, ["status siasatan", "investigation status"]),
    ("first_action_at", "Tindakan pertama", False, ["tindakan pertama", "tarikh tindakan", "first action", "regnofdt", "tarikh daftar notifikasi", "tkh daftar notifikasi"]),
    ("assigned_officer", "Pegawai", False, ["pegawai", "pegawai bertugas", "assigned officer", "officer"]),
    ("district", "Daerah", False, ["daerah", "district", "pkd", "daerah kesihatan"]),
    ("mukim", "Mukim", False, ["mukim", "subdistrict", "rsdmukimcd", "mukim/zon", "mukim zon"]),
    ("locality", "Lokaliti", False, ["lokaliti", "locality", "kawasan", "rsdlokalcd"]),
    ("premise_category", "Kategori premis", False, ["kategori premis", "premis", "premise category", "premise"]),
    ("institution", "Institusi", False, ["institusi", "nama institusi", "institution"]),
    ("lat", "Latitud", False, ["latitud", "latitude", "lat", "rsdlatitud", "latitude rso"]),
    ("lng", "Longitud", False, ["longitud", "longitude", "lng", "lon", "long", "rsdlngitud", "longitude rso"]),
    ("coordinates", "Koordinat GPS (lat, lng)", False, ["koordinat", "coordinates", "gps", "koordinat gps", "lokasi gps", "latlong", "lat long", "lat/long"]),
]
IDENT = re.compile(r"(^|\b)(nama( pesakit)?|name|ic|no\.? ?kp|mykad|kad pengenalan|passport|pasport|telefon|phone|tel|no\.? ?tel|alamat|address|e-?mel|email)(\b|$)", re.I)
DISEASES = [(r"deng|\bdf\b|\bdhf\b", "DENGUE"), (r"hfmd|tangan.*kaki|hand.*foot", "HFMD"), (r"keracunan|food ?poison|\bkrm\b", "FOOD_POISONING"),
            (r"tibi|\btb\b|tuberc|tuberk", "TB"), (r"campak|measles", "MEASLES"), (r"pertus|kokol", "PERTUSSIS"), (r"lepto", "LEPTO"), (r"malaria", "MALARIA"),
            (r"kolera|cholera", "CHOLERA"), (r"tifoid|typhoid|kepialu", "TYPHOID"), (r"difter|diphther", "DIPHTHERIA"), (r"rabies", "RABIES"),
            (r"hepatitis ?a\b|hep ?a\b", "HEPA"), (r"hepatitis|\bhep ?[bc]\b", "VIRAL_HEPATITIS"), (r"meningo", "MENINGO"), (r"\bafp\b|flaccid", "AFP"),
            (r"covid|sars-?cov-?2", "COVID19"), (r"\bmers\b|mers-?cov", "MERS_COV"), (r"avian|selesema burung|\bh5n\d|\bh7n\d", "AVIAN_INFLUENZA"),
            (r"\bhiv\b|\baids\b", "HIV"), (r"gonor", "GONORRHOEA"), (r"syphil|sifilis", "SYPHILIS"), (r"chancroid|cankroid", "CHANCROID"),
            (r"disentri|dysent", "DYSENTERY"), (r"kusta|lepros", "LEPROSY"), (r"typhus|tifus", "TYPHUS"), (r"chikungunya|cikungunya", "CHIKUNGUNYA"),
            (r"\bili\b|influenza", "ILI_CLUSTER")]


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9 ./]", "", re.sub(r"[_\s]+", " ", str(s).lower())).strip()


def auto_map(columns: list[str]) -> dict:
    """Exact matches first, then partial matches; a column is never re-used and identifier columns are never mapped."""
    m, used = {}, set()
    for key, _, _, syn in FIELDS:
        hit = next((c for c in columns if c not in used and _norm(c) in syn), None)
        if hit:
            used.add(hit)
        m[key] = hit
    for key, _, _, syn in FIELDS:
        if m[key]:
            continue
        hit = next((c for c in columns if c not in used and not IDENT.search(str(c)) and any(len(s) > 3 and s in _norm(c) for s in syn)), None)
        if hit:
            used.add(hit)
        m[key] = hit
    return m


def detect_header(rows: list[list]) -> int:
    """Exports often start with title rows: pick the row (first 20) that best matches known column names."""
    best, best_score = 0, -1
    for i, r in enumerate(rows[:20]):
        cells = [_norm(c) for c in r if str(c or "").strip()]
        if len(cells) < 2:
            continue
        score = sum(1 for c in cells if any(c in syn or any(len(s) > 3 and s in c for s in syn) for _, _, _, syn in FIELDS))
        if score > best_score:
            best, best_score = i, score
    return best if best_score >= 2 else 0


ICD = [(r"^A9[017]", "DENGUE"), (r"^B084", "HFMD"), (r"^(A05|T6[12])", "FOOD_POISONING"), (r"^A1[5-9]", "TB"), (r"^B05", "MEASLES"), (r"^A37", "PERTUSSIS"),
       (r"^A27", "LEPTO"), (r"^B5[0-4]", "MALARIA"), (r"^A00", "CHOLERA"), (r"^A01", "TYPHOID"), (r"^A36", "DIPHTHERIA"), (r"^A82", "RABIES"), (r"^B15", "HEPA"),
       (r"^A39", "MENINGO"), (r"^A80", "AFP"), (r"^B1[6-9]", "VIRAL_HEPATITIS"), (r"^U07", "COVID19"), (r"^B2[0-4]", "HIV"), (r"^A54", "GONORRHOEA"),
       (r"^A5[0-3]", "SYPHILIS"), (r"^A57", "CHANCROID"), (r"^A0[36]", "DYSENTERY"), (r"^A30", "LEPROSY"), (r"^A7[5-9]", "TYPHUS"), (r"^A920", "CHIKUNGUNYA"),
       (r"^J09", "AVIAN_INFLUENZA"), (r"^J1[01]", "ILI_CLUSTER")]


def map_disease(v: str) -> tuple[str, bool]:
    icd = re.sub(r"[^A-Z0-9]", "", v.upper())
    if re.match(r"^[A-Z]\d{2}", icd):
        for pat, code in ICD:
            if re.match(pat, icd):
                return code, True
    for pat, code in DISEASES:
        if re.search(pat, v, re.I):
            return code, True
    return "OTHER", False


MONTHS = {"jan": 1, "feb": 2, "mac": 3, "mar": 3, "apr": 4, "mei": 5, "may": 5, "jun": 6, "jul": 7, "ogo": 8, "ogos": 8, "aug": 8,
          "sep": 9, "sept": 9, "okt": 10, "oct": 10, "nov": 11, "dis": 12, "dec": 12}
_T = r"(?:[ T,]+(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*([AaPp]\.?[Mm]\.?)?)?"


def _mk(y, mo, d, h, mi, ap):
    h = int(h or 0)
    if ap:
        h = h % 12 + (12 if ap[0].lower() == "p" else 0)
    try:
        return datetime(int(y), int(mo), int(d), h, int(mi or 0), tzinfo=KL)
    except ValueError:  # impossible calendar dates such as 31/02 are rejected, never rolled over
        return None


def parse_dt(v) -> datetime | None:
    if v in (None, ""):
        return None
    if isinstance(v, datetime):
        return v if v.tzinfo else v.replace(tzinfo=KL)
    if isinstance(v, (int, float)) and 20000 < v < 80000:
        return (datetime(1899, 12, 30) + timedelta(days=float(v))).replace(tzinfo=KL)
    s = str(v).strip()
    m = re.match(r"^(\d{4})-(\d{1,2})-(\d{1,2})" + _T, s)
    if m:
        return _mk(m[1], m[2], m[3], m[4], m[5], m[6])
    m = re.match(r"^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})" + _T, s)
    if m:
        return _mk(m[3], m[2], m[1], m[4], m[5], m[6])
    m = re.match(r"^(\d{1,2})[ /.-]([A-Za-z]{3,5})[a-z]*[ /.-](\d{4})" + _T, s)
    if m and m[2].lower() in MONTHS:
        return _mk(m[3], MONTHS[m[2].lower()], m[1], m[4], m[5], m[6])
    return None


def _tidy(v):
    """Trim/collapse whitespace; upper-case exports become title case ("KG. PAYA JAKAS" -> "Kg. Paya Jakas")."""
    s = re.sub(r"\s+", " ", str(v if v is not None else "")).strip()
    if not s or s == "-" or re.fullmatch(r"(?i)n/?a|tiada|null|none", s):
        return None
    return re.sub(r"(^|[\s(/.-])([a-z])", lambda m: m[1] + m[2].upper(), s.lower()) if s == s.upper() and re.search("[A-Z]", s) else s


def _mukim(v):
    t = _tidy(v)
    return re.sub(r"(?i)^kg\.?\s+", "Kampung ", re.sub(r"(?i)^bt\.?\s+", "Batu ", re.sub(r"(?i)^sg\.?\s+", "Sungai ", t))) if t else None


def _klass(cls: str) -> str:
    if re.search("sah|confirm", cls):
        return "confirmed"
    if re.search("mungkin|probab", cls):
        return "probable"
    if re.search("syak|suspect", cls):
        return "suspected"
    if re.search("klinikal|clinical", cls):  # eNotifikasi "Status Diagnosis"
        return "clinical"
    if re.search(r"epid|epi ?link|pautan epidemiologi", cls):
        return "epi_linked"
    return "other" if cls else "unknown"


def _coords(v):
    m = re.search(r"(-?\d{1,3}\.\d+)\s*[,; ]\s*(-?\d{1,3}\.\d+)", str(v or ""))
    if not m:
        return None
    a, b = float(m[1]), float(m[2])
    return (b, a) if abs(b) <= 90 < abs(a) else (a, b)


def _bool(v):
    s = str(v or "").strip().lower()
    return True if s in ("ya", "yes", "y", "1", "true", "positif", "positive") else False if s in ("tidak", "no", "n", "0", "false", "negatif", "negative") else None


def _status(v, mapped, table):
    s = str(v or "").lower().strip()
    if not mapped or not s:
        return "unknown"
    return next((code for pat, code in table if re.search(pat, s)), "unknown")


REG = [(r"ganda|duplic", "duplicate"), (r"^(ign|cnl)$", "rejected"), (r"^reg$", "registered"), (r"^nof$", "pending"), (r"tolak|reject|abai|bukan kes|not a case|tidak (di)?daftar|tidak sah|invalid|batal|cancel", "rejected"),
       (r"daftar notifikasi|notifikasi didaftar", "pending"),  # eNotifikasi: notification accepted, case not yet registered
       (r"rujuk|refer|pindah|transfer", "referred"), (r"belum|pending|menunggu|baharu|baru|\bnew\b|draf|draft", "pending"), (r"daftar|regist|sah", "registered")]
INV = [(r"belum|tidak|not started|\bnot\b|pending|menunggu", "not_started"), (r"selesai|complet|tutup|closed|siap", "completed"),
       (r"berjalan|progress|sedang|dalam|ongoing|siasat", "in_progress")]


class _Tables(HTMLParser):
    """Minimal HTML table reader: many web systems export "Excel" as an HTML table saved with an .xls extension."""

    def __init__(self):
        super().__init__()
        self.tables, self._row, self._cell = [], None, None

    def handle_starttag(self, tag, attrs):
        if tag == "table":
            self.tables.append([])
        elif tag == "tr" and self.tables:
            self._row = []
        elif tag in ("td", "th") and self._row is not None:
            self._cell = []

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self._cell is not None and self._row is not None:
            self._row.append(re.sub(r"\s+", " ", "".join(self._cell)).strip())
            self._cell = None
        elif tag == "tr" and self._row is not None and self.tables:
            self.tables[-1].append(self._row)
            self._row = None

    def handle_data(self, data):
        if self._cell is not None:
            self._cell.append(data)


def _with_header(rows: list[list]) -> tuple[list[str], list[list]]:
    h = detect_header(rows)
    body = [r for r in rows[h + 1:] if any(str(x if x is not None else "").strip() for x in r)]
    return [str(c if c is not None else "").strip() for c in (rows[h] if rows else [])], body


def read_table(filename: str, data: bytes) -> tuple[list[str], list[list]]:
    name = filename.lower()
    if data[:2] == b"PK" or name.endswith(".xlsx"):
        from openpyxl import load_workbook
        ws = load_workbook(io.BytesIO(data), read_only=True, data_only=True).active
        return _with_header([list(r) for r in ws.iter_rows(values_only=True)])
    if data[:4] == bytes([0xD0, 0xCF, 0x11, 0xE0]):  # legacy binary .xls (OLE2), e.g. eNotifikasi "Muat Turun Fail"
        import xlrd
        book = xlrd.open_workbook(file_contents=data)
        sh = book.sheet_by_index(0)
        conv = lambda c: xlrd.xldate_as_datetime(c.value, book.datemode) if c.ctype == xlrd.XL_CELL_DATE else c.value  # noqa: E731
        return _with_header([[conv(sh.cell(r, c)) for c in range(sh.ncols)] for r in range(sh.nrows)])
    text = data.decode("utf-8-sig", errors="replace")
    if name.endswith(".json") or text.lstrip()[:1] in ("[", "{"):
        j = json.loads(text)
        arr = j if isinstance(j, list) else j.get("records") or j.get("data") or []
        cols = list(dict.fromkeys(k for o in arr for k in o))
        return cols, [[o.get(c) for c in cols] for o in arr]
    if re.search(r"(?i)<table[\s>]", text):
        p = _Tables()
        p.feed(text)
        return _with_header(max(p.tables, key=len) if p.tables else [])
    dialect = csv.Sniffer().sniff(text[:2048], delimiters=",;\t") if text.strip() else csv.excel
    return _with_header([r for r in csv.reader(io.StringIO(text), dialect) if any(x.strip() for x in r)])


def build_preview(filename: str, columns: list[str], rows: list[list], mapping: dict, existing_ids: set[str], district: str) -> dict:
    idx = {k: columns.index(v) for k, v in mapping.items() if v and v in columns}
    mapped = set(mapping.values())
    ignored = [c for c in columns if c not in mapped and IDENT.search(c)]
    errors, records, seen = [], [], set()
    dup_file = dup_existing = other_district = 0
    for i, row in enumerate(rows):
        get = lambda k: row[idx[k]] if k in idx and idx[k] < len(row) else None  # noqa: E731
        r = i + 2
        icd_raw = str(get("icd10") or "").strip()
        nid, draw = str(get("notification_id") or "").strip(), str(get("disease") or "").strip() or icd_raw
        notified = parse_dt(get("notified_at"))
        if not nid:
            errors.append({"row": r, "field": "notification_id", "message": "ID notifikasi tiada — baris diabaikan"})
        if not draw:
            errors.append({"row": r, "field": "disease", "message": "Penyakit tiada — baris diabaikan"})
        if not notified:
            errors.append({"row": r, "field": "notified_at", "message": "Tarikh notifikasi tidak sah/tiada (direkod sebagai tidak diketahui)"})
        if not nid or not draw:
            continue
        dist = _tidy(get("district"))
        if dist and re.search("[a-z]", dist, re.I) and district.lower() not in dist.lower():  # numeric district codes never exclude
            other_district += 1
            continue
        if nid in seen:
            dup_file += 1
            errors.append({"row": r, "field": "notification_id", "message": "ID berganda dalam fail — baris kedua diabaikan"})
            continue
        seen.add(nid)
        dup_existing += nid in existing_ids
        sub_raw = str(get("sub_disease") or "").strip()
        sub = map_disease(sub_raw) if sub_raw else ("OTHER", False)
        code, ok = sub if sub[1] else map_disease(draw)  # a recognised sub-diagnosis is more specific
        if not ok and icd_raw and icd_raw != draw:
            code, ok = map_disease(icd_raw)
        if not ok:
            errors.append({"row": r, "field": "disease", "message": f"'{draw}' tidak dikenali — dipetakan sebagai 'Penyakit berjangkit lain' untuk semakan"})
        try:
            lat = float(get("lat")) if get("lat") not in (None, "") else None
            lng = float(get("lng")) if get("lng") not in (None, "") else None
        except ValueError:
            lat = lng = None
            errors.append({"row": r, "field": "lat/lng", "message": "Koordinat tidak sah — ditanda untuk verifikasi"})
        if (lat is None or lng is None) and _coords(get("coordinates")):
            lat, lng = _coords(get("coordinates"))
        try:
            age = float(get("age")) if get("age") not in (None, "") else None
        except ValueError:
            age = None
        sx = str(get("sex") or "").strip().lower()
        cls = str(get("case_classification") or "").lower()
        d = lambda k: (parse_dt(get(k)).astimezone(KL).date().isoformat() if parse_dt(get(k)) else None)  # noqa: E731
        act = parse_dt(get("first_action_at"))
        reg_no, reg_at = _tidy(get("registration_no")), parse_dt(get("registered_at"))
        rs = _status(get("registration_status"), "registration_status" in idx, REG)
        if rs == "unknown" and "registration_status" not in idx and ("registration_no" in idx or "registered_at" in idx):
            rs = "registered" if (reg_no or reg_at) else "pending"  # no status column: a registration number/date means registered
        inv = _status(get("investigation_status"), "investigation_status" in idx, INV)
        # no investigation-status column (eNotifikasi): any PKD decision on the notification counts as action
        decided = "investigation_status" not in idx and (rs in ("registered", "rejected", "referred", "duplicate") or re.search(r"^nof$|daftar notifikasi|notifikasi didaftar", str(get("registration_status") or "").strip().lower()) is not None)
        adm = get("admitted")
        records.append({
            "notification_id": nid, "disease": code, "registration_no": reg_no,
            "case_classification": _klass(cls),
            "age": age, "sex": "M" if sx in ("l", "lelaki", "m", "male") else "F" if sx in ("p", "perempuan", "f", "female") else "U",
            "nationality": _tidy(get("nationality")), "onset_date": d("onset_date"), "diagnosis_date": d("diagnosis_date"),
            "notified_at": notified.isoformat() if notified else None, "received_at": (parse_dt(get("received_at")) or notified).isoformat() if (parse_dt(get("received_at")) or notified) else None,
            "facility": _tidy(get("facility")), "facility_type": _tidy(get("facility_type")),
            "lab_confirmed": _bool(get("lab_confirmed")) if "lab_confirmed" in idx else (bool(re.search("makmal|lab", cls)) if cls else None), "admitted": _bool(adm) if _bool(adm) is not None else (True if parse_dt(adm) else None), "outcome": _tidy(get("outcome")),
            "registration_status": rs, "registered_at": reg_at.isoformat() if reg_at else None, "investigation_status": inv,
            "first_action_at": act.isoformat() if act else None,
            "action_documentation": "documented" if (act or inv in ("in_progress", "completed") or decided) else "no_documented",
            "assigned_officer": _tidy(get("assigned_officer")), "district": district, "mukim": _mukim(get("mukim")), "locality": _tidy(get("locality")),
            "premise_category": _tidy(get("premise_category")), "institution": _tidy(get("institution")), "lat": lat, "lng": lng,
            "coord_source": "source_gps" if lat is not None and lng is not None else None, "source": "import",
        })
    if other_district:
        errors.insert(0, {"row": 0, "field": "district", "message": f"{other_district} rekod daerah lain diabaikan (hanya {district})"})
    return {"file_name": filename, "columns": columns, "mapping": mapping, "ignored_identifier_columns": ignored, "total": len(rows), "valid": len(records),
            "errors": errors, "duplicates_in_file": dup_file, "duplicates_existing": dup_existing, "sample": records[:15], "records": records}
