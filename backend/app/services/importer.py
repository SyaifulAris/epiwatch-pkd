"""Mode C — manual import of authorised exports (.xlsx / .csv / .json): column mapping, validation,
duplicate detection and preview. Direct identifiers are ignored and never stored."""
import csv
import io
import json
import re
from datetime import datetime, timedelta, timezone

KL = timezone(timedelta(hours=8))
FIELDS = [
    ("notification_id", "ID notifikasi", True, ["notification id", "notification_id", "id notifikasi", "no notifikasi", "no. notifikasi", "notif id"]),
    ("disease", "Penyakit", True, ["disease", "penyakit", "nama penyakit", "diagnosis penyakit"]),
    ("notified_at", "Tarikh/masa notifikasi", True, ["tarikh notifikasi", "notification date", "masa notifikasi", "date notified", "notified_at"]),
    ("case_classification", "Klasifikasi kes", False, ["klasifikasi", "klasifikasi kes", "case classification", "classification", "status kes"]),
    ("age", "Umur", False, ["umur", "age"]),
    ("sex", "Jantina", False, ["jantina", "sex", "gender"]),
    ("nationality", "Warganegara", False, ["warganegara", "kewarganegaraan", "nationality"]),
    ("onset_date", "Tarikh onset", False, ["tarikh onset", "onset", "date of onset", "onset date", "tarikh mula sakit"]),
    ("diagnosis_date", "Tarikh diagnosis", False, ["tarikh diagnosis", "diagnosis date", "date of diagnosis"]),
    ("received_at", "Tarikh/masa diterima", False, ["tarikh terima", "tarikh diterima", "date received", "masa terima", "received_at"]),
    ("facility", "Fasiliti", False, ["fasiliti", "facility", "notifying facility", "fasiliti pemberi notifikasi"]),
    ("lab_confirmed", "Pengesahan makmal", False, ["pengesahan makmal", "lab confirmed", "makmal", "lab"]),
    ("admitted", "Dimasukkan wad", False, ["dimasukkan wad", "kemasukan wad", "admitted", "admission"]),
    ("outcome", "Hasil", False, ["outcome", "hasil", "status akhir"]),
    ("registration_status", "Status pendaftaran", False, ["status pendaftaran", "status daftar", "registration status"]),
    ("registration_no", "No. pendaftaran", False, ["no pendaftaran", "no daftar", "no. daftar", "registration no"]),
    ("registered_at", "Tarikh daftar", False, ["tarikh daftar", "tarikh pendaftaran", "registration date"]),
    ("investigation_status", "Status siasatan", False, ["status siasatan", "investigation status"]),
    ("first_action_at", "Tindakan pertama", False, ["tindakan pertama", "tarikh tindakan", "first action"]),
    ("assigned_officer", "Pegawai", False, ["pegawai", "pegawai bertugas", "assigned officer", "officer"]),
    ("mukim", "Mukim", False, ["mukim", "subdistrict"]),
    ("locality", "Lokaliti", False, ["lokaliti", "locality", "kawasan"]),
    ("premise_category", "Kategori premis", False, ["kategori premis", "premis", "premise category", "premise"]),
    ("institution", "Institusi", False, ["institusi", "nama institusi", "institution"]),
    ("lat", "Latitud", False, ["latitud", "latitude", "lat"]),
    ("lng", "Longitud", False, ["longitud", "longitude", "lng", "lon", "long"]),
]
IDENT = re.compile(r"(^|\b)(nama( pesakit)?|name|ic|no\.? ?kp|mykad|kad pengenalan|passport|pasport|telefon|phone|tel|no\.? ?tel|alamat|address|e-?mel|email)(\b|$)", re.I)
DISEASES = [(r"deng|\bdf\b|\bdhf\b", "DENGUE"), (r"hfmd|tangan.*kaki|hand.*foot", "HFMD"), (r"keracunan|food ?poison|\bkrm\b", "FOOD_POISONING"),
            (r"tibi|\btb\b|tuberc|tuberk", "TB"), (r"campak|measles", "MEASLES"), (r"pertus|kokol", "PERTUSSIS"), (r"lepto", "LEPTO"), (r"malaria", "MALARIA"),
            (r"kolera|cholera", "CHOLERA"), (r"tifoid|typhoid|kepialu", "TYPHOID"), (r"difter|diphther", "DIPHTHERIA"), (r"rabies", "RABIES"),
            (r"hepatitis ?a\b|hep ?a\b", "HEPA"), (r"meningo", "MENINGO"), (r"\bafp\b|flaccid", "AFP"), (r"\bili\b|influenza", "ILI_CLUSTER")]


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9 ./]", "", re.sub(r"[_\s]+", " ", str(s).lower())).strip()


def auto_map(columns: list[str]) -> dict:
    m = {}
    for key, _, _, syn in FIELDS:
        hit = next((c for c in columns if _norm(c) in syn), None) or next((c for c in columns if any(len(s) > 3 and s in _norm(c) for s in syn)), None)
        m[key] = hit
    return m


def map_disease(v: str) -> tuple[str, bool]:
    for pat, code in DISEASES:
        if re.search(pat, v, re.I):
            return code, True
    return "OTHER", False


def parse_dt(v) -> datetime | None:
    if v in (None, ""):
        return None
    if isinstance(v, datetime):
        return v if v.tzinfo else v.replace(tzinfo=KL)
    if isinstance(v, (int, float)) and 20000 < v < 80000:
        return (datetime(1899, 12, 30) + timedelta(days=float(v))).replace(tzinfo=KL)
    s = str(v).strip()
    m = re.match(r"^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?", s)
    if m:
        return datetime(int(m[1]), int(m[2]), int(m[3]), int(m[4] or 0), int(m[5] or 0), tzinfo=KL)
    m = re.match(r"^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T](\d{1,2})[:.](\d{2}))?", s)
    if m:
        return datetime(int(m[3]), int(m[2]), int(m[1]), int(m[4] or 0), int(m[5] or 0), tzinfo=KL)
    return None


def _bool(v):
    s = str(v or "").strip().lower()
    return True if s in ("ya", "yes", "y", "1", "true", "positif", "positive") else False if s in ("tidak", "no", "n", "0", "false", "negatif", "negative") else None


def _status(v, mapped, table):
    s = str(v or "").lower()
    if not mapped or not s:
        return "unknown"
    return next((code for pat, code in table if re.search(pat, s)), "unknown")


REG = [(r"belum|pending", "pending"), (r"ganda|duplic", "duplicate"), (r"tolak|reject", "rejected"), (r"rujuk|refer", "referred"), (r"daftar|regist", "registered")]
INV = [(r"selesai|complet", "completed"), (r"berjalan|progress|sedang", "in_progress"), (r"belum|not", "not_started")]


def read_table(filename: str, data: bytes) -> tuple[list[str], list[list]]:
    name = filename.lower()
    if name.endswith(".xlsx"):
        from openpyxl import load_workbook
        ws = load_workbook(io.BytesIO(data), read_only=True, data_only=True).active
        rows = [list(r) for r in ws.iter_rows(values_only=True)]
        return [str(c or "").strip() for c in (rows[0] if rows else [])], rows[1:]
    text = data.decode("utf-8-sig", errors="replace")
    if name.endswith(".json"):
        j = json.loads(text)
        arr = j if isinstance(j, list) else j.get("records") or j.get("data") or []
        cols = list(dict.fromkeys(k for o in arr for k in o))
        return cols, [[o.get(c) for c in cols] for o in arr]
    dialect = csv.Sniffer().sniff(text[:2048], delimiters=",;\t") if text.strip() else csv.excel
    rows = [r for r in csv.reader(io.StringIO(text), dialect) if any(x.strip() for x in r)]
    return [c.strip() for c in (rows[0] if rows else [])], rows[1:]


def build_preview(filename: str, columns: list[str], rows: list[list], mapping: dict, existing_ids: set[str], district: str) -> dict:
    idx = {k: columns.index(v) for k, v in mapping.items() if v and v in columns}
    mapped = set(mapping.values())
    ignored = [c for c in columns if c not in mapped and IDENT.search(c)]
    errors, records, seen = [], [], set()
    dup_file = dup_existing = 0
    for i, row in enumerate(rows):
        get = lambda k: row[idx[k]] if k in idx and idx[k] < len(row) else None  # noqa: E731
        r = i + 2
        nid, draw = str(get("notification_id") or "").strip(), str(get("disease") or "").strip()
        notified = parse_dt(get("notified_at"))
        if not nid:
            errors.append({"row": r, "field": "notification_id", "message": "ID notifikasi tiada — baris diabaikan"})
        if not draw:
            errors.append({"row": r, "field": "disease", "message": "Penyakit tiada — baris diabaikan"})
        if not notified:
            errors.append({"row": r, "field": "notified_at", "message": "Tarikh notifikasi tidak sah/tiada (direkod sebagai tidak diketahui)"})
        if not nid or not draw:
            continue
        if nid in seen:
            dup_file += 1
            errors.append({"row": r, "field": "notification_id", "message": "ID berganda dalam fail — baris kedua diabaikan"})
            continue
        seen.add(nid)
        dup_existing += nid in existing_ids
        code, ok = map_disease(draw)
        if not ok:
            errors.append({"row": r, "field": "disease", "message": f"'{draw}' tidak dikenali — dipetakan sebagai 'Penyakit berjangkit lain' untuk semakan"})
        try:
            lat = float(get("lat")) if get("lat") not in (None, "") else None
            lng = float(get("lng")) if get("lng") not in (None, "") else None
        except ValueError:
            lat = lng = None
            errors.append({"row": r, "field": "lat/lng", "message": "Koordinat tidak sah — ditanda untuk verifikasi"})
        try:
            age = float(get("age")) if get("age") not in (None, "") else None
        except ValueError:
            age = None
        sx = str(get("sex") or "").strip().lower()
        cls = str(get("case_classification") or "").lower()
        d = lambda k: (parse_dt(get(k)).astimezone(KL).date().isoformat() if parse_dt(get(k)) else None)  # noqa: E731
        act = parse_dt(get("first_action_at"))
        records.append({
            "notification_id": nid, "disease": code, "registration_no": get("registration_no") or None,
            "case_classification": "confirmed" if re.search("sah|confirm", cls) else "probable" if re.search("mungkin|probab", cls) else "suspected" if re.search("syak|suspect", cls) else ("other" if cls else "unknown"),
            "age": age, "sex": "M" if sx in ("l", "lelaki", "m", "male") else "F" if sx in ("p", "perempuan", "f", "female") else "U",
            "nationality": get("nationality") or None, "onset_date": d("onset_date"), "diagnosis_date": d("diagnosis_date"),
            "notified_at": notified.isoformat() if notified else None, "received_at": (parse_dt(get("received_at")) or notified).isoformat() if (parse_dt(get("received_at")) or notified) else None,
            "facility": get("facility") or None, "lab_confirmed": _bool(get("lab_confirmed")), "admitted": _bool(get("admitted")), "outcome": get("outcome") or None,
            "registration_status": _status(get("registration_status"), "registration_status" in idx, REG),
            "registered_at": parse_dt(get("registered_at")).isoformat() if parse_dt(get("registered_at")) else None,
            "investigation_status": _status(get("investigation_status"), "investigation_status" in idx, INV),
            "first_action_at": act.isoformat() if act else None, "action_documentation": "documented" if act else "no_documented",
            "assigned_officer": get("assigned_officer") or None, "district": district, "mukim": get("mukim") or None, "locality": get("locality") or None,
            "premise_category": get("premise_category") or None, "institution": get("institution") or None, "lat": lat, "lng": lng,
            "coord_source": "source_gps" if lat is not None and lng is not None else None, "source": "import",
        })
    return {"file_name": filename, "columns": columns, "mapping": mapping, "ignored_identifier_columns": ignored, "total": len(rows), "valid": len(records),
            "errors": errors, "duplicates_in_file": dup_file, "duplicates_existing": dup_existing, "sample": records[:15], "records": records}
