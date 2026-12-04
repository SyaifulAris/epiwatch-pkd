"""Dashboard KPIs, epidemiological analysis, timeliness, facility performance and data quality
(mirror of frontend/src/engine/dashboard.ts + analytics.ts)."""
from collections import Counter
from statistics import mean, median

from app.epiweek import add_days, days_between, epi_week, epi_week_range, kl_date, period_range
from app.services.derive import AGE_GROUPS, DQ_LABELS, INCOMPLETE, apply_filter, case_date, is_excluded, iso, ts

ACTIVE_ALERT = {"new", "acknowledged", "under_verification"}
SEV = {"critical": 0, "high": 1, "moderate": 2, "information": 3}
CLASS_L = {"suspected": "Disyaki", "probable": "Kemungkinan", "clinical": "Klinikal", "epi_linked": "Pautan epidemiologi", "confirmed": "Disahkan", "other": "Lain-lain", "unknown": "Tidak diketahui"}
SEX_L = {"M": "Lelaki", "F": "Perempuan", "U": "Tidak diketahui"}
CAT_L = {"pending_registration": "Belum daftar", "pending_investigation": "Belum disiasat", "in_progress": "Dalam siasatan", "overdue": "Tertunggak",
         "completed": "Selesai", "closed": "Ditutup", "referred": "Dirujuk", "rejected_duplicate": "Ditolak/berganda", "unknown": "Tidak diketahui"}


def r1(x, dp=1):
    return None if x is None else round(x, dp)


def pct(n, d):
    return 100.0 * n / d if d else None


def q75(xs):
    if not xs:
        return None
    s = sorted(xs)
    pos = (len(s) - 1) * 0.75
    lo, hi = int(pos), min(int(pos) + 1, len(s) - 1)
    return s[lo] + (s[hi] - s[lo]) * (pos - lo)


def items(counter: Counter, label=lambda k: k, limit=None):
    rows = sorted(counter.items(), key=lambda kv: (-kv[1], kv[0]))
    rows = rows[:limit] if limit else rows
    return [{"key": k, "label": label(k), "count": v} for k, v in rows]


def sort_alerts(alerts: list[dict]) -> list[dict]:
    return sorted(alerts, key=lambda a: (SEV[a["severity"]], -(ts(a["updated_at"]) or 0)))


def in_range(cs, a, b, df):
    return [c for c in cs if (d := case_date(c, df)) is not None and a <= d <= b]


def timeliness(cases: list[dict], now: float) -> dict:
    v = [c for c in cases if not is_excluded(c)]

    def delay(key, label, unit, f):
        xs, miss = [], 0
        for c in v:
            x = f(c)
            if x is None or x < 0:
                miss += 1
            else:
                xs.append(x)
        return {"key": key, "label": label, "unit": unit, "median": r1(median(xs)) if xs else None, "p75": r1(q75(xs)), "n": len(xs), "missing": miss}

    def h(a, b):
        a, b = ts(a), ts(b)
        return (b - a) / 3600 if a is not None and b is not None else None

    delays = [
        delay("diag_to_notif", "Diagnosis → notifikasi", "d", lambda c: days_between(c["diagnosis_date"], kl_date(c["notified_at"])) if c.get("diagnosis_date") and c.get("notified_at") else None),
        delay("notif_to_receipt", "Notifikasi → diterima PKD", "h", lambda c: h(c.get("notified_at"), c.get("received_at"))),
        delay("receipt_to_reg", "Diterima → didaftar", "h", lambda c: h(c.get("received_at"), c.get("registered_at"))),
        delay("reg_to_action", "Didaftar → siasatan/tindakan pertama", "h", lambda c: h(c.get("registered_at"), c.get("first_action_at"))),
        delay("receipt_to_action", "Diterima → tindakan pertama", "h", lambda c: h(c.get("received_at"), c.get("first_action_at"))),
    ]
    on = sum(1 for c in v if c["late_notification"] is False)
    late = sum(1 for c in v if c["late_notification"] is True)
    na = len(v) - on - late
    r_on = r_late = r_pend = r_na = 0
    for c in v:
        if not c["action_deadline"]:
            r_na += 1
            continue
        dl, fa = ts(c["action_deadline"]), ts(c.get("first_action_at"))
        if fa is not None:
            if fa <= dl:
                r_on += 1
            else:
                r_late += 1
        elif now <= dl:
            r_pend += 1
        else:
            r_late += 1
    return {
        "delays": delays,
        "notification_on_time": {"on_time": on, "late": late, "not_assessable": na, "pct_on_time": r1(pct(on, on + late))},
        "response_on_time": {"on_time": r_on, "late": r_late, "pending_within": r_pend, "not_assessable": r_na, "pct_on_time": r1(pct(r_on, r_on + r_late))},
        "definitions": [
            "Kelewatan dikira hanya bagi rekod yang mempunyai kedua-dua cap masa; rekod tanpa cap masa dilaporkan sebagai 'tidak boleh dinilai', bukan lewat.",
            "Notifikasi tepat masa: numerator = notifikasi dalam tempoh peraturan penyakit (dikira dari penghujung hari diagnosis); denominator = notifikasi yang boleh dinilai.",
            "Respons tepat masa: numerator = tindakan pertama sebelum tarikh akhir peraturan; denominator = kes dengan tarikh akhir yang sudah bertindak atau telah melepasi tarikh akhir.",
        ],
    }


DQ_W = {"missing_notification_id": 3, "missing_disease": 3, "missing_notification_date": 3, "missing_classification": 2, "missing_onset": 2,
        "inconsistent_dates": 2, "missing_locality": 2, "probable_duplicate": 2, "missing_investigation_status": 1, "invalid_coordinates": 1,
        "outside_district": 1, "low_confidence_geocode": 1, "pending_geocode": 1, "stale_source": 1}


def data_quality(cases: list[dict]) -> dict:
    n = len(cases)
    comps = []
    for k, w in DQ_W.items():
        cnt = sum(1 for c in cases if k in c["dq_flags"])
        comps.append({"key": k, "label": DQ_LABELS[k], "count": cnt, "weight": w, "pct": r1(pct(cnt, n) or 0)})
    pen = sum(c["weight"] * c["count"] / n for c in comps) / sum(DQ_W.values()) if n else 0
    return {"score": r1(100 * (1 - pen)) if n else None, "n": n, "components": comps,
            "method": "Skor = 100 × (1 − Σ(wᵢ × pᵢ) / Σwᵢ), pᵢ = perkadaran rekod dengan isu i, wᵢ = pemberat (3 = medan kritikal, 2 = penting, 1 = sokongan).",
            "flagged": [c for c in cases if c["dq_flags"]][:200]}


def build_dashboard(cases, alerts, rules, now: float, today: str, scope: str) -> dict:
    def k(key, color, f, sc=""):
        return {"key": key, "color": color, "filter": f, "link": None, "scope": sc, "value": len(apply_filter(cases, f, today))}
    sp = scope
    kpis = [
        k("today", "blue", {"period": "today"}), k("new_since_sync", "blue", {"newSinceSync": True}), k("yesterday", "navy", {"period": "yesterday"}),
        k("this_week", "navy", {"period": "this_week"}), k("this_month", "navy", {"period": "this_month"}), k("ytd", "navy", {"period": "ytd"}),
        k("pending_registration", "amber", {"period": sp, "status": "pending_registration", "sort": "longest"}, sp),
        k("pending_investigation", "amber", {"period": sp, "status": "pending_investigation", "sort": "longest"}, sp),
        k("no_action", "red", {"period": sp, "status": "no_action", "sort": "longest"}, sp),
        k("overdue", "red", {"period": sp, "status": "overdue", "sort": "longest"}, sp),
        k("late", "amber", {"period": sp, "status": "late"}, sp),
        {"key": "active_alerts", "color": "red", "value": sum(1 for a in alerts if a["status"] in ACTIVE_ALERT), "filter": None, "link": "/ews", "scope": ""},
        {"key": "confirmed_outbreaks", "color": "purple", "value": sum(1 for a in alerts if a["status"] == "confirmed"), "filter": None, "link": "/outbreaks", "scope": ""},
        k("incomplete", "grey", {"period": sp, "status": "incomplete"}, sp), k("pending_geocode", "grey", {"period": sp, "status": "pending_geocode"}, sp),
        k("completed", "green", {"period": sp, "status": "completed"}, sp),
    ]
    name = lambda code: rules.get(code, {}).get("name_ms", code)  # noqa: E731
    cnt = Counter(c["disease"] for c in apply_filter(cases, {"period": "today"}, today)).most_common()
    top = [{"key": d, "name": name(d), "count": n} for d, n in cnt[:6]]
    if sum(n for _, n in cnt[6:]):
        top.append({"key": "OTHERS", "name": "Lain-lain", "count": sum(n for _, n in cnt[6:])})
    daily = Counter(kl_date(c["notified_at"]) for c in cases if c.get("notified_at"))
    baseline = round(mean(daily.get(add_days(today, -i), 0) for i in range(7, 35)), 1)
    trend = [{"date": add_days(today, -i), "count": daily.get(add_days(today, -i), 0), "baseline": baseline} for i in range(6, -1, -1)]
    scoped = apply_filter(cases, {"period": "7d" if sp == "today" else sp}, today)
    return {
        "generated_at": iso(now), "today": today, "scope": sp, "kpis": kpis, "today_by_disease": top, "trend": trend,
        "baseline_note": "Baseline = purata notifikasi harian 28 hari sebelum tetingkap 7 hari (hari ini adalah separa hari).",
        "active_alerts": sort_alerts([a for a in alerts if a["status"] in ACTIVE_ALERT or a["status"] == "confirmed"])[:6],
        "data_quality_score": data_quality(scoped)["score"],
    }


def build_analytics(all_cases, q: dict, today: str, rules: dict, population: dict | None, now: float) -> dict:
    name = lambda code: rules.get(code, {}).get("name_ms", code)  # noqa: E731
    df = q.get("dateField", "notification")
    base = [c for c in all_cases if (not q.get("disease") or c["disease"] == q["disease"]) and (not q.get("mukim") or c.get("mukim") == q["mukim"])]
    a, b = period_range(q.get("period", "30d"), today, q.get("from"), q.get("to"))
    cases = in_range(base, a, b, df)
    span = days_between(a, b) + 1
    prev = in_range(base, add_days(a, -span), add_days(a, -1), df)
    daily = Counter(case_date(c, df) for c in base)
    series, window = [], []
    for i in range(min(span, 400)):
        d = add_days(a, i)
        window = (window + [daily.get(d, 0)])[-7:]
        hist = [daily.get(add_days(d, -365 * y + k), 0) for y in (1, 2) for k in range(-14, 15)]
        series.append({"date": d, "count": daily.get(d, 0), "rolling7": round(mean(window), 2) if len(window) == 7 else None, "baseline": round(mean(hist), 2)})
    top5 = [d for d, _ in Counter(c["disease"] for c in cases).most_common(5)]
    binw = "week" if span > 62 else "day"
    bin_of = (lambda d: d) if binw == "day" else (lambda d: f"ME{epi_week(d)['week']}/{str(epi_week(d)['year'])[2:]}")
    curve = {}
    for i in range(min(span, 1200)):
        curve.setdefault(bin_of(add_days(a, i)), {})
    for c in cases:
        row = curve.setdefault(bin_of(case_date(c, df)), {})
        key = c["disease"] if c["disease"] in top5 else "OTHERS"
        row[key] = row.get(key, 0) + 1
    weekly = []
    cw = epi_week(b)
    for i in range(11, -1, -1):
        w = epi_week(add_days(cw["start"], -7 * i))
        ly = epi_week_range(w["year"] - 1, min(w["week"], 52))
        has = any((d := case_date(c, df)) is not None and d <= ly[1] for c in base)
        weekly.append({"label": f"ME{w['week']}", "count": len(in_range(base, w["start"], w["end"], df)), "last_year": len(in_range(base, ly[0], ly[1], df)) if has else None})
    ages = Counter(c["age_group"] for c in cases)
    inc = {"available": False, "rows": [], "note": "Kadar insiden tidak dikira: denominator populasi rasmi mengikut mukim belum dikonfigurasi (jadual population)."}
    if population:
        m = Counter(c.get("mukim") for c in cases)
        inc = {"available": True, "note": "Kadar per 100,000 populasi bagi tempoh dipilih.", "rows": [{"key": k, "cases": m.get(k, 0), "population": p, "rate": round(m.get(k, 0) / p * 1e5, 1)} for k, p in population.items()]}
    pn = len(prev)
    return {
        "range": {"from": a, "to": b}, "date_field": df, "total": len(cases), "previous_total": pn,
        "pct_change": round((len(cases) - pn) / pn * 100, 1) if pn else None,
        "pct_change_note": "Tempoh sebelumnya 0 kes — peratus perubahan tidak dikira." if pn == 0 else None,
        "undated": sum(1 for c in base if case_date(c, df) is None), "series": series,
        "epicurve": [{"bin": k, **v} for k, v in curve.items()], "epicurve_keys": [{"key": k, "label": name(k)} for k in top5] + [{"key": "OTHERS", "label": "Lain-lain"}],
        "epicurve_bin": binw, "weekly": weekly,
        "top_diseases": items(Counter(c["disease"] for c in cases), name, 10),
        "by_age": [{"key": g, "label": "Tidak diketahui" if g == "TD" else g, "count": ages.get(g, 0)} for g in AGE_GROUPS],
        "by_sex": items(Counter(c["sex"] for c in cases), lambda k: SEX_L.get(k, k)),
        "by_mukim": items(Counter(c.get("mukim") or "Tidak diketahui" for c in cases)),
        "by_locality": items(Counter(c.get("locality") or "Tidak diketahui" for c in cases), limit=15),
        "by_facility": items(Counter(c.get("facility") or "Tidak diketahui" for c in cases), limit=15),
        "by_classification": items(Counter(c["case_classification"] for c in cases), lambda k: CLASS_L.get(k, k)),
        "by_status": items(Counter(c["category"] for c in cases), lambda k: CAT_L.get(k, k)),
        "timeliness": timeliness(cases, now), "incidence": inc,
        "baseline": {"method": "Baseline sejarah = purata harian ±14 hari di sekitar tarikh yang sama bagi 2 tahun sebelumnya. Purata bergerak 7 hari.",
                     "note": "Lengkung berdasarkan tarikh onset; hari terkini mungkin kurang dilaporkan." if df == "onset" else "Trend berdasarkan tarikh notifikasi/pentadbiran — BUKAN insiden mengikut onset."},
    }


def facility_performance(all_cases, q: dict, today: str, now: float) -> dict:
    a, b = period_range(q.get("period", "30d"), today, q.get("from"), q.get("to"))
    cases = in_range(all_cases, a, b, "notification")
    groups: dict[str, list] = {}
    for c in cases:
        groups.setdefault(c.get("facility") or "Tidak diketahui", []).append(c)
    rows = []
    for f, cs in groups.items():
        on = sum(1 for c in cs if c["late_notification"] is False)
        late = sum(1 for c in cs if c["late_notification"] is True)
        d1 = [days_between(c["diagnosis_date"], kl_date(c["notified_at"])) for c in cs if c.get("diagnosis_date") and c.get("notified_at")]
        d2 = [(ts(c["received_at"]) - ts(c["notified_at"])) / 3600 for c in cs if c.get("notified_at") and c.get("received_at")]
        rows.append({"facility": f, "facility_type": cs[0].get("facility_type"), "notifications": len(cs), "assessable": on + late, "on_time": on, "late": late,
                     "pct_on_time": r1(pct(on, on + late)), "median_diag_to_notif_d": r1(median(d1)) if d1 else None,
                     "median_notif_to_receipt_h": r1(median(d2)) if d2 else None,
                     "incomplete": sum(1 for c in cs if any(x in INCOMPLETE for x in c["dq_flags"])),
                     "duplicates": sum(1 for c in cs if c.get("probable_duplicate_of") or c["registration_status"] == "duplicate")})
    rows.sort(key=lambda r: -r["notifications"])
    trend = []
    cw = epi_week(b)
    for i in range(7, -1, -1):
        w = epi_week(add_days(cw["start"], -7 * i))
        cs = in_range(all_cases, w["start"], w["end"], "notification")
        on = sum(1 for c in cs if c["late_notification"] is False)
        late = sum(1 for c in cs if c["late_notification"] is True)
        comp = sum(1 for c in cs if not any(x in INCOMPLETE for x in c["dq_flags"]))
        trend.append({"label": f"ME{w['week']}", "pct_on_time": r1(pct(on, on + late)), "pct_complete": r1(pct(comp, len(cs)))})
    return {"range": {"from": a, "to": b}, "rows": rows, "trend": trend, "timeliness": timeliness(cases, now),
            "definitions": ["% tepat masa = notifikasi dalam tempoh ÷ notifikasi yang boleh dinilai. Tempoh mengikut peraturan penyakit AKTIF sahaja.",
                            "Notifikasi tanpa tarikh diagnosis atau tanpa peraturan aktif TIDAK diklasifikasikan sebagai lewat.",
                            "Tidak lengkap = sekurang-kurangnya satu medan kritikal tiada."]}
