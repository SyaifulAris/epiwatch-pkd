"""Case derivation, data-quality flags, filtering and sorting.
Mirror of frontend/src/engine/derive.ts + filter.ts so the browser demo and the backend give identical results.
"""
from datetime import datetime, timezone

from app.epiweek import kl_date, period_range, to_dt

H = 3600.0
DAY = 86400.0
EXCLUDED = {"rejected", "duplicate", "referred"}
INCOMPLETE = {"missing_notification_id", "missing_disease", "missing_classification", "missing_onset",
              "missing_notification_date", "missing_locality", "missing_investigation_status"}
DQ_LABELS = {
    "missing_notification_id": "ID notifikasi tiada", "missing_disease": "Penyakit tiada", "missing_classification": "Klasifikasi kes tiada",
    "missing_onset": "Tarikh onset tiada", "missing_notification_date": "Tarikh notifikasi tiada", "inconsistent_dates": "Tarikh tidak konsisten",
    "missing_investigation_status": "Status siasatan tiada", "missing_locality": "Lokaliti tiada", "invalid_coordinates": "Koordinat tidak sah",
    "outside_district": "Koordinat di luar daerah", "low_confidence_geocode": "Geokod keyakinan rendah / anggaran", "pending_geocode": "Belum digeokod",
    "probable_duplicate": "Kemungkinan berganda", "stale_source": "Rekod sumber tidak dikemas kini >14 hari (kes terbuka)",
}
AGE_GROUPS = ["<1", "1-4", "5-9", "10-14", "15-19", "20-29", "30-39", "40-49", "50-59", "60+", "TD"]


def ts(x) -> float | None:
    dt = to_dt(x)
    return dt.timestamp() if dt else None


def iso(t) -> str | None:
    if t is None:
        return None
    dt = datetime.fromtimestamp(t, timezone.utc) if isinstance(t, (int, float)) else to_dt(t).astimezone(timezone.utc)
    return dt.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def age_group(age) -> str:
    if age is None:
        return "TD"
    for lim, g in ((1, "<1"), (5, "1-4"), (10, "5-9"), (15, "10-14"), (20, "15-19"), (30, "20-29"), (40, "30-39"), (50, "40-49"), (60, "50-59")):
        if age < lim:
            return g
    return "60+"


def is_excluded(c: dict) -> bool:
    return c["registration_status"] in EXCLUDED


def is_done(c: dict) -> bool:
    return bool(c["closed"]) or c["investigation_status"] == "completed"


def dq_flags(c: dict, bbox, now: float) -> list[str]:
    f = []
    if not c.get("notification_id"):
        f.append("missing_notification_id")
    if not c.get("disease"):
        f.append("missing_disease")
    if c["case_classification"] == "unknown":
        f.append("missing_classification")
    if not c.get("onset_date"):
        f.append("missing_onset")
    if not c.get("notified_at"):
        f.append("missing_notification_date")
    if c["investigation_status"] == "unknown":
        f.append("missing_investigation_status")
    if not c.get("locality") and not c.get("mukim"):
        f.append("missing_locality")
    nd = kl_date(c["notified_at"]) if c.get("notified_at") else None
    on, dg = c.get("onset_date"), c.get("diagnosis_date")
    rg, rc, nt = ts(c.get("registered_at")), ts(c.get("received_at")), ts(c.get("notified_at"))
    if (on and dg and on > dg) or (dg and nd and dg > nd) or (on and nd and on > nd) or (rg and rc and rg < rc - H) or (rc and nt and rc < nt - H):
        f.append("inconsistent_dates")
    lat, lng = c.get("lat"), c.get("lng")
    if lat is None and lng is None:
        f.append("pending_geocode")
    elif lat is None or lng is None or abs(lat) > 90 or abs(lng) > 180:
        f.append("invalid_coordinates")
    elif lat < bbox[0] or lat > bbox[2] or lng < bbox[1] or lng > bbox[3]:
        f.append("outside_district")
    elif (c.get("coord_source") == "locality_centroid" or (c.get("geocode_confidence") is not None and c["geocode_confidence"] < 0.6)) and not c.get("geocode_verified"):
        f.append("low_confidence_geocode")
    if c.get("probable_duplicate_of"):
        f.append("probable_duplicate")
    lu = ts(c.get("last_updated_at"))
    if not is_done(c) and not is_excluded(c) and lu and now - lu > 14 * DAY:
        f.append("stale_source")
    return f


def derive(c: dict, rules: dict, now: float, bbox, last_sync_id: str | None) -> dict:
    rule = rules.get(c["disease"])
    active = bool(rule) and rule.get("status") == "active"
    rec = ts(c.get("received_at"))
    dl = rec + rule["investigation_deadline_hours"] * H if rec is not None and active and rule.get("investigation_deadline_hours") is not None else None
    done, excl = is_done(c), is_excluded(c)
    overdue = (not excl) and (not done) and not c.get("first_action_at") and dl is not None and now > dl
    late = None
    if active and rule.get("notification_deadline_hours") is not None and c.get("notified_at") and c.get("diagnosis_date"):
        start = ts(c["diagnosis_date"] + "T00:00:00+08:00") + DAY  # end of diagnosis day (date-only field)
        late = ts(c["notified_at"]) - start > rule["notification_deadline_hours"] * H
    rs, inv = c["registration_status"], c["investigation_status"]
    if rs in ("rejected", "duplicate"):
        cat = "rejected_duplicate"
    elif rs == "referred":
        cat = "referred"
    elif c["closed"]:
        cat = "closed"
    elif inv == "completed":
        cat = "completed"
    elif overdue:
        cat = "overdue"
    elif rs == "pending":
        cat = "pending_registration"
    elif rs == "unknown" or inv == "unknown":
        cat = "unknown"
    elif inv == "in_progress":
        cat = "in_progress"
    else:
        cat = "pending_investigation"
    v = dict(c)
    v.update(
        disease_name=rule["name_ms"] if rule else c["disease"], priority=rule["priority"] if rule else "low", age_group=age_group(c.get("age")),
        action_deadline=iso(dl), elapsed_hours=max(0.0, (now - rec) / H) if rec is not None else None, overdue=overdue,
        late_notification=late, category=cat, is_new=rec is not None and now - rec <= 24 * H,
        new_since_sync=bool(last_sync_id) and c.get("first_seen_sync_id") == last_sync_id, dq_flags=dq_flags(c, bbox, now),
    )
    return v


def case_date(c: dict, field: str) -> str | None:
    if field == "onset":
        return c.get("onset_date")
    if field == "diagnosis":
        return c.get("diagnosis_date")
    key = {"notification": "notified_at", "receipt": "received_at", "registration": "registered_at"}[field]
    return kl_date(c[key]) if c.get(key) else None


def match_status(c: dict, s: str) -> bool:
    rs, inv = c["registration_status"], c["investigation_status"]
    return {
        "all": lambda: True,
        "new": lambda: c["is_new"],
        "pending_registration": lambda: rs == "pending",
        "registered": lambda: rs == "registered",
        "pending_investigation": lambda: rs == "registered" and inv == "not_started" and not c["closed"],
        "in_progress": lambda: inv == "in_progress" and not c["closed"],
        "no_action": lambda: not is_excluded(c) and not is_done(c) and c["action_documentation"] != "documented",
        "confirmed_no_action": lambda: c["action_documentation"] == "confirmed_none",
        "overdue": lambda: c["overdue"],
        "completed": lambda: is_done(c) and not is_excluded(c),
        "closed": lambda: bool(c["closed"]),
        "referred": lambda: rs == "referred",
        "rejected_duplicate": lambda: rs in ("rejected", "duplicate"),
        "unknown": lambda: rs == "unknown" or inv == "unknown",
        "incomplete": lambda: any(f in INCOMPLETE for f in c["dq_flags"]),
        "pending_geocode": lambda: "pending_geocode" in c["dq_flags"] or "low_confidence_geocode" in c["dq_flags"],
        "late": lambda: c["late_notification"] is True,
        "outbreak": lambda: bool(c.get("outbreak_id")),
    }.get(s, lambda: True)()


PRI = {"critical": 0, "high": 1, "medium": 2, "low": 3}


def sort_cases(cs: list[dict], sort: str) -> list[dict]:
    t = lambda c: ts(c.get("received_at")) or 0  # noqa: E731
    s = lambda x: x or "￿"  # noqa: E731
    if sort == "priority":
        return sorted(cs, key=lambda c: (PRI[c["priority"]], not c["overdue"], t(c)))
    if sort == "longest":
        return sorted(cs, key=lambda c: (is_done(c) or is_excluded(c), t(c)))
    if sort == "disease":
        return sorted(cs, key=lambda c: (c["disease_name"], -t(c)))
    if sort == "locality":
        return sorted(cs, key=lambda c: (s(c.get("mukim")), s(c.get("locality")), -t(c)))
    if sort == "officer":
        return sorted(cs, key=lambda c: (s(c.get("assigned_officer")), -t(c)))
    return sorted(cs, key=lambda c: -t(c))


def apply_filter(cs: list[dict], f: dict, today: str) -> list[dict]:
    out = cs
    if f.get("ids"):
        ids = set(f["ids"] if isinstance(f["ids"], list) else str(f["ids"]).split(","))
        out = [c for c in out if c["id"] in ids]
    if f.get("period") and f["period"] != "all":
        a, b = period_range(f["period"], today, f.get("from"), f.get("to"))
        df = f.get("dateField") or "notification"
        out = [c for c in out if (d := case_date(c, df)) is not None and a <= d <= b]
    for k in ("disease", "mukim", "locality", "facility"):
        if f.get(k):
            out = [c for c in out if c.get(k) == f[k]]
    if f.get("officer"):
        out = [c for c in out if c.get("assigned_officer") == f["officer"]]
    if f.get("status") and f["status"] != "all":
        out = [c for c in out if match_status(c, f["status"])]
    if str(f.get("newSinceSync", "")).lower() == "true":
        out = [c for c in out if c["new_since_sync"]]
    if f.get("search"):
        q = f["search"].strip().lower()
        keys = ("case_ref", "notification_id", "registration_no", "disease_name", "disease", "facility", "locality", "mukim", "institution")
        out = [c for c in out if any(c.get(k) and q in str(c[k]).lower() for k in keys)]
    return sort_cases(out, f.get("sort") or "recent")
