"""Deterministic SYNTHETIC notifications for demonstration mode (Mode D). Not real patients.
Each day is generated from a seeded RNG; a planned workflow timeline is converted to the status at time T."""
import math
import random
from datetime import date, datetime, timedelta, timezone

from app.epiweek import KL

MUKIMS = [("Sungai Segamat", 2.508, 102.818, .27), ("Gemereh", 2.532, 102.838, .08), ("Buloh Kasap", 2.556, 102.762, .08), ("Jementah", 2.446, 102.695, .10),
          ("Gemas", 2.585, 102.615, .05), ("Labis", 2.385, 103.02, .14), ("Chaah", 2.245, 103.045, .09), ("Bekok", 2.322, 103.15, .06),
          ("Pogoh", 2.578, 102.905, .04), ("Jabi", 2.44, 102.86, .05), ("Sermin", 2.48, 102.745, .04)]
FACILITIES = [("Hospital Daerah (Demo)", "Hospital Kerajaan"), ("KK Bandar (Demo)", "Klinik Kesihatan"), ("KK Labis (Demo)", "Klinik Kesihatan"),
              ("KK Chaah (Demo)", "Klinik Kesihatan"), ("Klinik Swasta A (Demo)", "Klinik Swasta"), ("Klinik Swasta B (Demo)", "Klinik Swasta")]
OFFICERS = [("Pegawai Demo A (PPKP)", "Unit CDC"), ("Pegawai Demo B (PPKA)", "Unit CDC"), ("Pegawai Demo C (PPKP)", "Unit Vektor"), ("Pegawai Demo E (PKP)", "Unit Keselamatan Makanan")]
# code, lambda/day, seasonal amplitude, peak day-of-year, age range, institution probability, onset lag range
RATES = [("DENGUE", 3.0, .45, 20, (3, 75), 0, (2, 5)), ("HFMD", 1.3, .5, 130, (0, 7), .45, (1, 3)), ("TB", 1.0, 0, 0, (15, 80), 0, (20, 60)),
         ("FOOD_POISONING", .25, 0, 0, (5, 60), .4, (0, 1)), ("LEPTO", .2, .3, 340, (15, 65), 0, (3, 7)), ("OTHER", .15, 0, 0, (1, 70), 0, (1, 5)),
         ("MEASLES", .025, 0, 0, (1, 20), 0, (3, 5)), ("PERTUSSIS", .03, 0, 0, (0, 2), 0, (7, 14)), ("HEPA", .02, 0, 0, (5, 50), 0, (5, 10))]
INSTITUTIONS = {"HFMD": ["Taska Demo Ceria", "Tadika Demo Bestari", "Taska Demo Permata"], "FOOD_POISONING": ["Asrama Demo SMK Seri Jaya", "Kantin Demo Kilang Bekok"]}


def _poisson(rng: random.Random, lam: float) -> int:
    L, k, p = math.exp(-lam), 0, 1.0
    while True:
        k += 1
        p *= rng.random()
        if p <= L:
            return k - 1


def _record(day: date, code: str, i: int, spec) -> dict:
    _, _, _, _, ages, instp, onset = spec
    rid = f"{day:%Y%m%d}-{code}-{i}"
    r = random.Random(rid)
    minute = 480 + r.random() * 540 if r.random() < .8 else 1020 + r.random() * 390
    received = datetime(day.year, day.month, day.day, tzinfo=KL) + timedelta(minutes=int(minute))
    notified = received - timedelta(hours=r.random() * 2.5)
    diag = (notified - timedelta(hours=(30 + r.random() * 80) if r.random() < .15 else r.random() * 20)).astimezone(KL).date()
    m = r.choices(MUKIMS, weights=[x[3] for x in MUKIMS])[0]
    inst = r.choice(INSTITUTIONS[code]) if code in INSTITUTIONS and r.random() < instp else None
    fac = r.choice(FACILITIES)
    lab = r.random() < .7
    u = r.random()
    reg_status = "referred" if u < .015 else "rejected" if u < .03 else "registered"
    reg = received + timedelta(hours=.5 + r.random() * r.random() * 34)
    act = reg + timedelta(hours=1 + r.random() * r.random() * 44) if reg_status == "registered" else None
    comp = act + timedelta(hours=24 + r.random() * 144) if act else None
    off = r.choice(OFFICERS)
    has_xy = r.random() > .05
    return {
        "_id": rid, "notification_id": f"DEMO-{rid}", "disease": code,
        "case_classification": "confirmed" if lab else r.choice(["probable", "suspected"]), "age": round(ages[0] + r.random() * (ages[1] - ages[0])),
        "sex": "M" if r.random() < .52 else "F", "nationality": "Warganegara" if r.random() < .88 else "Bukan Warganegara",
        "onset_date": (diag - timedelta(days=r.randint(*onset))).isoformat() if r.random() > .08 else None, "diagnosis_date": diag.isoformat(),
        "notified_at": notified, "received_at": received, "facility": fac[0], "facility_type": fac[1], "lab_confirmed": lab, "admitted": r.random() < .3,
        "mukim": m[0], "locality": f"Lokaliti Demo {m[0]} {r.randint(1, 4)}", "institution": inst, "premise_category": "Institusi" if inst else "Kediaman",
        "lat": m[1] + (r.random() - .5) * .03 if has_xy else None, "lng": m[2] + (r.random() - .5) * .03 if has_xy else None,
        "coord_source": "address_geocode" if has_xy else None, "geocode_confidence": round(.6 + r.random() * .38, 2) if has_xy else None,
        "_plan": {"reg_status": reg_status, "reg": reg, "act": act, "comp": comp, "officer": off},
    }


def generate_day(day: date) -> list[dict]:
    out = []
    doy = day.timetuple().tm_yday
    for spec in RATES:
        code, lam, amp, peak = spec[:4]
        rng = random.Random(f"{day.isoformat()}|{code}")
        n = _poisson(rng, lam * (1 + amp * math.cos(2 * math.pi * (doy - peak) / 365)))
        out += [_record(day, code, i, spec) for i in range(n)]
    return out


def scenarios(today: date) -> list[dict]:
    """Test scenarios relative to today: HFMD nursery cluster, suspected measles, Labis dengue increase."""
    out = []
    spec = {s[0]: s for s in RATES}
    def mk(key, code, day, hh, mm, **o):
        rec = _record(day, code, 900 + len(out), spec[code])
        rec.update(_id=f"S-{today:%Y%m%d}-{key}", notification_id=f"DEMO-S-{today:%Y%m%d}-{key}")
        t = datetime(day.year, day.month, day.day, hh, mm, tzinfo=KL)
        rec.update(received_at=t, notified_at=t - timedelta(minutes=30), diagnosis_date=day.isoformat(), **o)
        rec["_plan"]["reg"] = t + timedelta(hours=2)
        rec["_plan"]["act"] = None
        return rec
    y = today - timedelta(days=1)
    for k, (d, hh, mm, age) in enumerate([(y, 10, 5, 3), (y, 15, 20, 2), (today, 9, 12, 4)]):
        out.append(mk(f"HFMD{k}", "HFMD", d, hh, mm, age=age, institution="Taska Demo Ceria", mukim="Sungai Segamat", locality="Taman Demo Bukit Hijau",
                      lat=2.5121 + k * .0002, lng=102.8203, coord_source="premise", geocode_confidence=.95, geocode_verified=True))
    out.append(mk("MEA1", "MEASLES", today, 11, 40, age=7, case_classification="suspected", mukim="Jementah", locality="Taman Demo Jementah Jaya"))
    for k in range(7):
        out.append(mk(f"DEN{k}", "DENGUE", today - timedelta(days=max(0, 5 - k)), 9 + k % 6, 10, mukim="Labis", locality="Taman Demo Labis Jaya"))
    return out


def snapshot(rec: dict, T: datetime) -> dict:
    """Source-system view of the record at time T."""
    p = rec["_plan"]
    reg_done = p["reg"] <= T
    rs = p["reg_status"] if reg_done else "pending"
    act = rs == "registered" and p["act"] is not None and p["act"] <= T
    comp = act and p["comp"] is not None and p["comp"] <= T
    out = {k: v for k, v in rec.items() if not k.startswith("_")}
    out.update(
        registration_status=rs, registered_at=p["reg"] if reg_done else None, investigation_status="completed" if comp else "in_progress" if act else "not_started",
        first_action_at=p["act"] if act else None, action_documentation="documented" if act else "no_documented",
        investigation_completed_at=p["comp"] if comp else None, assigned_officer=p["officer"][0] if reg_done else None,
        assigned_unit=p["officer"][1] if reg_done else None, registration_no=f"JHR/SGT/{rec['received_at']:%Y}/{rec['_id'][-6:]}" if reg_done and rs == "registered" else None,
        district="Segamat", source="demo",
    )
    return out


def records_between(start: datetime, end: datetime, today: date) -> list[dict]:
    """All synthetic records received in (start, end], as seen at `end`."""
    out, d = [], start.astimezone(KL).date()
    while d <= end.astimezone(KL).date():
        out += generate_day(d)
        d += timedelta(days=1)
    out += scenarios(today)
    return [snapshot(r, end) for r in out if start < r["received_at"] <= end]


def now_kl() -> datetime:
    return datetime.now(timezone.utc).astimezone(KL)
