"""Disease rule TEMPLATES (mirror of frontend/src/demo/rules.ts).
No official MOH threshold or mandatory deadline is asserted. In production every rule is seeded as
status=draft / verification=pending_verification and stays inactive until the District Epidemiologist enters
the verified guideline values and approves it. DEMO parameters are only activated when DATA_SOURCE_MODE=D.
"""
import copy

GENERIC = ["Verifikasi klasifikasi kes dan maklumat notifikasi.", "Nilai pautan epidemiologi antara kes.",
           "Jalankan siasatan awal mengikut garis panduan penyakit.", "Laksanakan langkah kawalan khusus penyakit selepas verifikasi."]
OFF = {"enabled": False, "min_cases": 2, "window_days": 7, "group_by": "locality", "radius_m": 500, "require_linkage": True}
NOSTAT = {"enabled": False, "method": "poisson", "threshold": 0.005, "min_cases": 3, "level": "district"}


def R(code, ms, en, short, pri, **o):
    r = {
        "code": code, "name_ms": ms, "name_en": en, "short": short, "priority": pri, "status": "draft",
        "verification": "pending_verification", "demo_only": True,
        "case_definition": "Rujuk 'Case Definitions for Infectious Diseases in Malaysia' (edisi semasa KKM). Masukkan teks definisi kes rasmi selepas semakan Pakar Epidemiologi Daerah.",
        "notification_deadline_hours": None, "investigation_deadline_hours": None, "single_case_alert": False,
        "cluster": dict(OFF), "statistical": dict(NOSTAT),
        "outbreak_verification": "Pengesahan wabak hanya oleh Pakar Epidemiologi Daerah selepas verifikasi klasifikasi kes, pautan epidemiologi dan siasatan awal, mengikut garis panduan KKM yang berkuat kuasa.",
        "recommended_actions": GENERIC,
        "guideline_title": "Case Definitions for Infectious Diseases in Malaysia; Akta Pencegahan dan Pengawalan Penyakit Berjangkit 1988 (Akta 342)",
        "guideline_edition": "Belum disahkan", "effective_date": None, "reference_url": "", "approved_by": None, "approved_at": None, "updated_at": None,
    }
    r.update(o)
    return r


def C(n, days, by, radius=500):
    return {"enabled": True, "min_cases": n, "window_days": days, "group_by": by, "radius_m": radius, "require_linkage": True}


TEMPLATES = [
    R("DENGUE", "Demam Denggi", "Dengue fever", "Denggi", "high", notification_deadline_hours=24, investigation_deadline_hours=24,
      statistical={"enabled": True, "method": "poisson", "threshold": 0.005, "min_cases": 5, "level": "mukim"},
      recommended_actions=["Sahkan klasifikasi kes dan keputusan makmal.", "Semak status lokaliti dalam sistem eDengue.", "Selaraskan aktiviti kawalan vektor mengikut garis panduan semasa.", "Pantau kes baharu di lokaliti/mukim terlibat."]),
    R("HFMD", "Penyakit Tangan, Kaki dan Mulut", "Hand, foot and mouth disease", "HFMD", "high", notification_deadline_hours=24, investigation_deadline_hours=24,
      cluster=C(3, 2, "institution"),
      recommended_actions=["Verifikasi klasifikasi kes.", "Nilai pautan epidemiologi (institusi/taska).", "Jalankan siasatan awal di premis.", "Semak keperluan penghantaran RAT.", "Laksanakan ACD jika perlu.", "Laksanakan langkah kawalan khusus penyakit selepas verifikasi."]),
    R("FOOD_POISONING", "Keracunan Makanan", "Food poisoning", "KRM", "high", notification_deadline_hours=24, investigation_deadline_hours=24,
      cluster=C(2, 2, "institution"),
      recommended_actions=["Verifikasi kes dan sejarah pendedahan makanan.", "Siasat premis makanan bersama Unit Keselamatan Makanan.", "Ambil sampel mengikut SOP.", "Semak keperluan penghantaran RAT."]),
    R("TB", "Tuberkulosis", "Tuberculosis", "Tibi", "medium", notification_deadline_hours=168, investigation_deadline_hours=168,
      recommended_actions=["Sahkan diagnosis dan pendaftaran rawatan.", "Jalankan saringan kontak rapat.", "Pastikan DOTS dimulakan."]),
    R("MEASLES", "Campak (Measles)", "Measles", "Campak", "critical", notification_deadline_hours=24, investigation_deadline_hours=24, single_case_alert=True,
      recommended_actions=["Verifikasi segera klasifikasi kes.", "Ambil spesimen makmal mengikut garis panduan.", "Kesan kontak dan semak status imunisasi.", "Laksanakan langkah kawalan khusus selepas verifikasi."]),
    R("PERTUSSIS", "Pertusis", "Pertussis", "Pertusis", "high", notification_deadline_hours=24, investigation_deadline_hours=48, cluster=C(2, 21, "locality")),
    R("LEPTO", "Leptospirosis", "Leptospirosis", "Lepto", "high", notification_deadline_hours=168, investigation_deadline_hours=48, cluster=C(2, 14, "radius", 1000)),
    R("MALARIA", "Malaria", "Malaria", "Malaria", "high", notification_deadline_hours=24, investigation_deadline_hours=24, single_case_alert=True),
    R("CHOLERA", "Kolera", "Cholera", "Kolera", "critical", notification_deadline_hours=24, investigation_deadline_hours=24, single_case_alert=True),
    R("TYPHOID", "Demam Kepialu / Tifoid", "Typhoid", "Tifoid", "high", notification_deadline_hours=24, investigation_deadline_hours=48, cluster=C(2, 30, "locality")),
    R("DIPHTHERIA", "Difteria", "Diphtheria", "Difteria", "critical", notification_deadline_hours=24, investigation_deadline_hours=24, single_case_alert=True),
    R("RABIES", "Rabies", "Rabies", "Rabies", "critical", notification_deadline_hours=24, investigation_deadline_hours=24, single_case_alert=True),
    R("HEPA", "Hepatitis A", "Hepatitis A", "Hep A", "medium", notification_deadline_hours=168, investigation_deadline_hours=72, cluster=C(2, 30, "locality")),
    R("MENINGO", "Jangkitan Meningokokal", "Meningococcal disease", "Meningokokal", "critical", notification_deadline_hours=24, investigation_deadline_hours=24, single_case_alert=True),
    R("AFP", "Acute Flaccid Paralysis (AFP)", "Acute flaccid paralysis", "AFP", "critical", notification_deadline_hours=24, investigation_deadline_hours=48, single_case_alert=True),
    R("ILI_CLUSTER", "Kluster ILI / Influenza", "Influenza-like illness cluster", "ILI", "medium", notification_deadline_hours=24, investigation_deadline_hours=48, cluster=C(3, 3, "institution")),
    # Other notifiable diseases as eNotifikasi names them: templates only (no deadlines or thresholds until verified).
    R("VIRAL_HEPATITIS", "Hepatitis Virus (B, C & lain-lain)", "Viral hepatitis (B, C & other)", "Hep B/C", "medium"),
    R("COVID19", "COVID-19", "COVID-19", "COVID-19", "medium"),
    R("HIV", "HIV/AIDS", "HIV/AIDS", "HIV", "medium"),
    R("GONORRHOEA", "Gonorea", "Gonorrhoea", "Gonorea", "low"),
    R("SYPHILIS", "Sifilis", "Syphilis", "Sifilis", "medium"),
    R("CHANCROID", "Chancroid", "Chancroid", "Chancroid", "low"),
    R("DYSENTERY", "Disentri", "Dysentery", "Disentri", "medium"),
    R("LEPROSY", "Kusta", "Leprosy", "Kusta", "medium"),
    R("TYPHUS", "Tifus", "Typhus", "Tifus", "medium"),
    R("CHIKUNGUNYA", "Chikungunya", "Chikungunya", "Chikungunya", "medium"),
    R("AVIAN_INFLUENZA", "Influenza Avian", "Avian influenza", "Avian Flu", "critical", single_case_alert=True),
    R("MERS_COV", "MERS-CoV", "MERS-CoV", "MERS", "critical", single_case_alert=True),
    R("OTHER", "Penyakit berjangkit lain", "Other notifiable disease", "Lain-lain", "low"),
]


def production_rules() -> list[dict]:
    """Drafts: inactive, no deadlines/thresholds until verified and approved."""
    out = []
    for t in TEMPLATES:
        r = copy.deepcopy(t)
        r.update(status="draft", demo_only=False, notification_deadline_hours=None, investigation_deadline_hours=None, single_case_alert=False)
        r["cluster"]["enabled"] = False
        r["statistical"]["enabled"] = False
        out.append(r)
    return out


def demo_rules() -> list[dict]:
    return [dict(copy.deepcopy(t), status="active", approved_by="DEMO (bukan kelulusan rasmi)") for t in TEMPLATES]
