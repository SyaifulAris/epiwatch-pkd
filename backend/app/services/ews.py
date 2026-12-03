"""Epidemiological Early Warning Engine. Produces SIGNALS for verification; never declares outbreaks.
Methods: rule-based (single high-priority case, locality/institution clusters), statistical (Poisson, EARS C2,
moving average, historical limits, simplified Farrington Flexible via statsmodels) and spatial (DBSCAN, haversine).
"""
from collections import Counter
from math import sqrt
from statistics import mean, stdev

import numpy as np
from scipy.stats import norm, poisson

from app.epiweek import add_days, fmt_dt, kl_date
from app.services.derive import is_excluded, iso, ts

H, DAY = 3600.0, 86400.0
ACTIVE = {"new", "acknowledged", "under_verification", "confirmed"}
TRANSITIONS = {"new": ["acknowledged", "dismissed"], "acknowledged": ["under_verification", "dismissed"],
               "under_verification": ["confirmed", "dismissed"], "confirmed": ["resolved"], "dismissed": ["resolved"], "resolved": []}
SEV_FROM_PRI = {"critical": "critical", "high": "high", "medium": "moderate", "low": "information"}


def _precise(c):
    return c.get("lat") is not None and c.get("lng") is not None and c.get("coord_source") != "locality_centroid" and not {"outside_district", "invalid_coordinates"} & set(c["dq_flags"])


def sd(xs):
    return stdev(xs) if len(xs) > 1 else 0.0


def dbscan_clusters(points: list[dict], eps_m: float, min_pts: int) -> list[list[str]]:
    if len(points) < min_pts:
        return []
    from sklearn.cluster import DBSCAN
    X = np.radians([[p["lat"], p["lng"]] for p in points])
    labels = DBSCAN(eps=eps_m / 6_371_000, min_samples=min_pts, metric="haversine").fit_predict(X)
    out: dict[int, list[str]] = {}
    for p, lab in zip(points, labels):
        if lab >= 0:
            out.setdefault(int(lab), []).append(p["id"])
    return list(out.values())


def farrington(history: list[tuple[float, int]], t_now: float, alpha: float) -> tuple[float, float] | None:
    """Simplified Farrington Flexible: quasi-Poisson GLM with optional linear trend on reference windows,
    overdispersion phi from Pearson chi2, threshold on the 2/3-power scale. Returns (expected, upper) or None.
    Validate against R surveillance::farringtonFlexible before operational use."""
    if len(history) < 10:
        return None
    import statsmodels.api as sm
    t = np.array([h[0] for h in history])
    y = np.array([h[1] for h in history], dtype=float)
    X = sm.add_constant(t)
    try:
        fit = sm.GLM(y, X, family=sm.families.Poisson()).fit(scale="X2")
        use_trend = fit.pvalues[1] < 0.05
        if not use_trend:
            fit = sm.GLM(y, np.ones((len(y), 1)), family=sm.families.Poisson()).fit(scale="X2")
        mu0 = float(np.exp(fit.params[0] + (fit.params[1] * t_now if use_trend else 0)))
        if use_trend and mu0 > y.max():
            fit = sm.GLM(y, np.ones((len(y), 1)), family=sm.families.Poisson()).fit(scale="X2")
            mu0 = float(np.exp(fit.params[0]))
        phi = max(1.0, float(fit.scale))
    except Exception:  # noqa: BLE001
        return None
    z = norm.ppf(1 - alpha)
    upper = mu0 * (1 + (2 / 3) * z * sqrt(phi / max(mu0, 1e-6))) ** 1.5
    return mu0, upper


def detect_signals(cases: list[dict], rules: list[dict], now: float) -> list[dict]:
    today = kl_date(iso(now))
    out = []
    eligible = [c for c in cases if not is_excluded(c) and not c.get("probable_duplicate_of") and c.get("received_at")]
    for rule in rules:
        if rule.get("status") != "active":
            continue
        cs = [c for c in eligible if c["disease"] == rule["code"]]
        if not cs:
            continue
        base = {"disease": rule["code"], "disease_name": rule["name_ms"], "rule_code": rule["code"], "demo_rule": rule.get("demo_only", False),
                "recommended_actions": rule.get("recommended_actions", [])}
        if rule.get("single_case_alert"):
            for c in cs:
                if now - ts(c["received_at"]) <= 72 * H:
                    out.append({**base, "method": "rule_single", "severity": "critical", "trigger": f"Kes tunggal penyakit keutamaan tinggi: {rule['name_ms']}",
                                "group_key": f"case:{c['id']}", "locality": c.get("locality"), "mukim": c.get("mukim"), "case_ids": [c["id"]], "window_hours": 72,
                                "center": {"lat": c["lat"], "lng": c["lng"], "radius_m": 500} if _precise(c) else None,
                                "evidence": [f"1 kes ({c['case_classification']}) dinotifikasi {fmt_dt(c.get('notified_at'))} oleh {c.get('facility') or 'fasiliti tidak diketahui'}.",
                                             f"Peraturan {rule['code']}: amaran kes tunggal diaktifkan."]})
        cl = rule.get("cluster", {})
        if cl.get("enabled"):
            recent = [c for c in cs if ts(c["received_at"]) >= now - cl["window_days"] * DAY]
            link = ["Peraturan memerlukan pautan epidemiologi — sahkan secara manual sebelum pengesahan wabak."] if cl.get("require_linkage") else []
            if cl["group_by"] == "radius":
                pts = [c for c in recent if _precise(c)]
                for ids in dbscan_clusters(pts, cl["radius_m"], cl["min_cases"]):
                    mem = [c for c in recent if c["id"] in ids]
                    out.append({**base, "method": "spatial", "severity": SEV_FROM_PRI[rule["priority"]],
                                "trigger": f"{len(ids)} kes dalam radius {cl['radius_m']} m dalam {cl['window_days']} hari", "group_key": f"sp:{sorted(ids)[0]}",
                                "locality": mem[0].get("locality"), "mukim": mem[0].get("mukim"), "case_ids": ids, "window_hours": cl["window_days"] * 24,
                                "center": {"lat": mean(m["lat"] for m in mem), "lng": mean(m["lng"] for m in mem), "radius_m": cl["radius_m"]},
                                "evidence": [f"DBSCAN (eps {cl['radius_m']} m, minPts {cl['min_cases']}) mengenal pasti {len(ids)} kes.",
                                             f"Koordinat anggaran/tidak sah dikecualikan: {len(recent) - len(pts)} rekod.", *link]})
            else:
                groups: dict[str, list] = {}
                for c in recent:
                    k = c.get("institution") if cl["group_by"] == "institution" else (f"{c.get('mukim') or ''}|{c['locality']}" if c.get("locality") else None)
                    if k:
                        groups.setdefault(k, []).append(c)
                for k, mem in groups.items():
                    if len(mem) < cl["min_cases"]:
                        continue
                    first = min(mem, key=lambda c: c["received_at"])
                    span = (now - ts(first["received_at"])) / H
                    pts = [m for m in mem if _precise(m)]
                    inst = cl["group_by"] == "institution"
                    out.append({**base, "method": "rule_cluster", "severity": SEV_FROM_PRI[rule["priority"]],
                                "trigger": f"{len(mem)} notifikasi berkaitan institusi yang sama dalam {cl['window_days'] * 24} jam" if inst else f"{len(mem)} kes di lokaliti yang sama dalam {cl['window_days']} hari",
                                "group_key": f"{cl['group_by']}:{k}", "locality": mem[0].get("institution") if inst else mem[0].get("locality"), "mukim": mem[0].get("mukim"),
                                "case_ids": [m["id"] for m in mem], "window_hours": round(span),
                                "center": {"lat": mean(p["lat"] for p in pts), "lng": mean(p["lng"] for p in pts), "radius_m": 500} if pts else None,
                                "evidence": [f"{len(mem)} kes {rule['name_ms']} (ambang peraturan: ≥{cl['min_cases']} dalam {cl['window_days']} hari).",
                                             f"Kes pertama diterima {fmt_dt(first['received_at'])}; tempoh {round(span)} jam.", *link]})
        st = rule.get("statistical", {})
        if st.get("enabled"):
            groups = {}
            for c in cs:
                groups.setdefault(c.get("mukim") or "Tidak diketahui" if st["level"] == "mukim" else "Daerah", []).append(c)
            for g, mem in groups.items():
                daily = Counter(kl_date(c["notified_at"]) for c in mem if c.get("notified_at"))
                block = lambda end, n=7: sum(daily.get(add_days(end, -i), 0) for i in range(n))  # noqa: E731
                recent = [c for c in mem if c.get("notified_at") and kl_date(c["notified_at"]) > add_days(today, -7)]
                x, ids, signal, ev = len(recent), [c["id"] for c in recent], False, []
                m = st["method"]
                if m in ("poisson", "moving_average"):
                    blocks = [block(add_days(today, -7 * b)) for b in range(2, 10)]
                    if m == "poisson":
                        lam = max(mean(blocks), 0.5)
                        p = float(poisson.sf(x - 1, lam))
                        signal = x >= st["min_cases"] and p < st["threshold"]
                        ev = [f"7 hari terakhir: {x} kes; baseline λ = {lam:.2f}/minggu (8 minggu, jalur pengawal 1 minggu).", f"P(X ≥ {x}) = {p:.2e} (ambang α = {st['threshold']})."]
                    else:
                        mu, s = mean(blocks), max(sd(blocks), 1)
                        signal = x >= st["min_cases"] and x > mu + st["threshold"] * s
                        ev = [f"7 hari terakhir: {x}; purata bergerak {mu:.2f} ± {s:.2f} (k = {st['threshold']})."]
                elif m == "ears_c2":
                    t = add_days(today, -1)
                    xt = daily.get(t, 0)
                    b = [daily.get(add_days(t, -i), 0) for i in range(3, 10)]
                    mu, s = mean(b), max(sd(b), 0.5)
                    c2 = (xt - mu) / s
                    x, ids = xt, [c["id"] for c in mem if c.get("notified_at") and kl_date(c["notified_at"]) == t]
                    signal = xt >= st["min_cases"] and c2 > st["threshold"]
                    ev = [f"EARS C2 bagi {t}: kiraan {xt}, baseline {mu:.2f} ± {s:.2f}, C2 = {c2:.2f} (ambang {st['threshold']})."]
                else:
                    hist = []
                    first_day = min(daily) if daily else today
                    for y in (1, 2, 3):
                        for k in range(-3, 4):
                            end = add_days(today, -364 * y + 7 * k)
                            if add_days(end, -6) >= first_day:
                                hist.append((-(364 * y - 7 * k) / 7.0, block(end)))
                    if m == "farrington":
                        res = farrington(hist, 0.0, float(st["threshold"]) if st["threshold"] < 0.5 else 0.01)
                        if res:
                            signal = x >= st["min_cases"] and x > res[1]
                            ev = [f"Farrington Flexible (dipermudah): jangkaan {res[0]:.2f}, had atas {res[1]:.2f}, diperhati {x} ({len(hist)} tetingkap rujukan)."]
                        else:
                            ev = ["Data sejarah tidak mencukupi untuk Farrington (perlu ≥ 2–3 tahun)."]
                    elif len(hist) >= 10:
                        vals = [h[1] for h in hist]
                        mu, s = mean(vals), max(sd(vals), 1)
                        signal = x >= st["min_cases"] and x > mu + st["threshold"] * s
                        ev = [f"7 hari terakhir: {x}; had sejarah = {mu:.2f} + {st['threshold']}×{s:.2f} ({len(vals)} tetingkap)."]
                if signal:
                    out.append({**base, "method": "statistical", "severity": "moderate",
                                "trigger": f"Peningkatan {rule['name_ms']} melebihi baseline" + (f" di Mukim {g}" if st["level"] == "mukim" else " peringkat daerah"),
                                "group_key": f"stat:{st['level']}:{g}", "locality": None, "mukim": g if st["level"] == "mukim" else None, "case_ids": ids,
                                "window_hours": 24 if m == "ears_c2" else 168, "center": None,
                                "evidence": [*ev, "Isyarat statistik bergantung kepada kelengkapan pelaporan; sahkan dengan semakan kes dan lokaliti."]})
    return out


def merge_alerts(existing: list[dict], signals: list[dict], now_iso: str) -> tuple[list[dict], list[dict], list[dict]]:
    alerts = [dict(a, case_ids=list(a["case_ids"]), events=list(a["events"])) for a in existing]
    created, updated = [], []
    dpart = kl_date(now_iso).replace("-", "")
    seq = sum(1 for a in alerts if dpart in a["code"])
    for s in signals:
        op = next((a for a in alerts if a["status"] in ACTIVE and a["disease"] == s["disease"] and a["method"] == s["method"]
                   and (a["group_key"] == s["group_key"] or set(a["case_ids"]) & set(s["case_ids"]))), None)
        if op:
            fresh = [i for i in s["case_ids"] if i not in op["case_ids"]]
            if fresh:
                op["case_ids"] += fresh
                op["case_count"] = len(op["case_ids"])
                op["new_cases_since_review"] += len(fresh)
                op["updated_at"] = now_iso
                op["evidence"] = s["evidence"]
                op["events"].append({"at": now_iso, "by": "Sistem", "from": op["status"], "to": op["status"], "note": f"{len(fresh)} kes baharu dikaitkan dengan amaran ini."})
                updated.append(op)
            continue
        if any(a["status"] not in ACTIVE and a["disease"] == s["disease"] and a["group_key"] == s["group_key"] and set(s["case_ids"]) <= set(a["case_ids"]) for a in alerts):
            continue  # closed cluster: re-alert only when new cases appear
        seq += 1
        a = {"id": f"al-{dpart}-{seq}-{s['disease']}", "code": f"EWS-{dpart}-{seq:03d}", "status": "new", "detected_at": now_iso, "updated_at": now_iso,
             "assigned_officer": None, "outbreak_id": None, "new_cases_since_review": 0, "case_count": len(s["case_ids"]),
             "events": [{"at": now_iso, "by": "Sistem", "from": None, "to": "new", "note": "Isyarat dikesan selepas synchronisation. Status: menunggu verifikasi epidemiologi."}],
             **{k: s[k] for k in ("disease", "disease_name", "severity", "method", "rule_code", "trigger", "group_key", "locality", "mukim", "case_ids",
                                  "window_hours", "evidence", "recommended_actions", "center", "demo_rule")}}
        alerts.insert(0, a)
        created.append(a)
    return alerts, created, updated
