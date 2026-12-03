"""Deterministic Bahasa Melayu daily/weekly reports and WhatsApp summary (mirror of frontend/src/engine/reports.ts).
Generated only from database records; never implies outbreak confirmation without officer verification."""
from collections import Counter

from app.epiweek import add_days, day_name, epi_week, epi_week_range, fmt_date, fmt_dt, hour_label, kl_date, week1_start
from app.services.derive import is_excluded, iso, match_status, ts

SEV = {"critical": "Kritikal", "high": "Tinggi", "moderate": "Sederhana", "information": "Maklumat"}
AST = {"new": "Baharu — menunggu verifikasi epidemiologi", "acknowledged": "Diakui — menunggu verifikasi", "under_verification": "Dalam verifikasi",
       "confirmed": "Wabak disahkan oleh pegawai", "dismissed": "Ditolak", "resolved": "Diselesaikan"}
ACTIVE = {"new", "acknowledged", "under_verification", "confirmed"}


def nd(c):
    return kl_date(c["notified_at"]) if c.get("notified_at") else None


def change(a, b):
    d = a - b
    s = "+" if d >= 0 else ""
    return f"{s}{d} kes ({s}{round(d / b * 100, 1)}%)" if b > 0 else f"{s}{d} kes (peratus tidak dikira kerana tempoh perbandingan 0 kes)"


def status_of(arr):
    return {k: sum(1 for c in arr if match_status(c, s)) for k, s in
            (("reg", "pending_registration"), ("inv", "pending_investigation"), ("noact", "no_action"), ("ovd", "overdue"), ("done", "completed"))}


def top(counter: Counter, n=3, fmt=lambda k, v: f"{k} ({v})"):
    return ", ".join(fmt(k, v) for k, v in sorted(counter.items(), key=lambda kv: (-kv[1], str(kv[0])))[:n]) or "Tiada"


def build_daily(cases, alerts, rules: dict, date: str, now: float, sync_at: float | None, stale: bool, stale_reason, dq_score, demo: bool, reconciled=None) -> dict:
    name = lambda k: rules.get(k, {}).get("name_ms", k)  # noqa: E731
    short = lambda k: rules.get(k, {}).get("short", k)  # noqa: E731
    y, w = add_days(date, -1), epi_week(date)
    ytd0 = week1_start(w["year"]).isoformat()
    valid = [c for c in cases if c["registration_status"] != "duplicate"]
    T = [c for c in valid if nd(c) == date]
    Y = [c for c in valid if nd(c) == y]
    W = [c for c in valid if nd(c) and w["start"] <= nd(c) <= date]
    YTD = [c for c in valid if nd(c) and ytd0 <= nd(c) <= date]
    new_since = sum(1 for c in cases if c["new_since_sync"])
    slot = hour_label(iso(sync_at)) if sync_at else None
    prov = slot == "2330H"
    codes = {c["disease"] for c in T + Y + W}
    cnt = lambda arr, k: sum(1 for c in arr if c["disease"] == k)  # noqa: E731
    table = sorted(({"disease": name(k), "code": k, "today": cnt(T, k), "yesterday": cnt(Y, k), "week": cnt(W, k), "ytd": cnt(YTD, k)} for k in codes), key=lambda r: (-r["today"], -r["week"]))
    sT = status_of(T)
    back = [c for c in cases if nd(c) and add_days(date, -30) <= nd(c) < date]
    sB = status_of(back)
    l7 = [c for c in valid if nd(c) and add_days(date, -7) < nd(c) <= date]
    p7 = [c for c in valid if nd(c) and add_days(date, -14) < nd(c) <= add_days(date, -7)]
    sex = Counter(c["sex"] for c in W)
    act = [a for a in alerts if a["status"] in ACTIVE]
    stat = [a for a in act if a["method"] == "statistical"]
    imp = [c for c in valid if c.get("received_at") and now - ts(c["received_at"]) <= 72 * 3600 and c["priority"] == "critical" and not is_excluded(c)]
    w30 = [c for c in cases if nd(c) and nd(c) > add_days(date, -30)]
    miss_on = sum(1 for c in w30 if "missing_onset" in c["dq_flags"])
    miss_loc = sum(1 for c in w30 if "missing_locality" in c["dq_flags"])
    no_geo = sum(1 for c in w30 if {"pending_geocode", "low_confidence_geocode"} & set(c["dq_flags"]))
    recs = [f"{a['disease_name']}{' (' + a['locality'] + ')' if a.get('locality') else ' (Mukim ' + a['mukim'] + ')' if a.get('mukim') else ''}: {'; '.join(a['recommended_actions'][:3]) or 'Verifikasi kes dan pautan epidemiologi.'}" for a in act if a["status"] != "confirmed"]
    recs += [f"Wabak {a.get('outbreak_id') or a['code']} ({a['disease_name']}): teruskan langkah kawalan dan pemantauan kes baharu." for a in act if a["status"] == "confirmed"]
    if sT["reg"] + sB["reg"]:
        recs.append(f"Daftarkan {sT['reg'] + sB['reg']} kes yang belum didaftarkan (hari ini {sT['reg']}; tunggakan {sB['reg']}).")
    if sT["ovd"] + sB["ovd"]:
        recs.append(f"Semak segera {sT['ovd'] + sB['ovd']} kes yang melebihi tempoh tindakan.")
    if miss_on + miss_loc:
        recs.append(f"Lengkapkan maklumat yang tiada (onset: {miss_on}, lokaliti: {miss_loc}) bersama fasiliti pemberi notifikasi.")
    recs = recs or ["Teruskan pemantauan rutin."]
    L = ["LAPORAN HARIAN SURVELAN PENYAKIT BERJANGKIT", "PKD: Segamat", f"Tarikh: {fmt_date(date)} ({day_name(date)})",
         f"Minggu Epidemiologi: ME {w['week']}/{w['year']} ({fmt_date(w['start'])} – {fmt_date(w['end'])})",
         f"Masa kemas kini: {slot or 'Tiada synchronisation berjaya'}" + (" — LAPORAN SEMENTARA AKHIR HARI (notifikasi 2330H–2400H akan direkonsiliasi pada sync 0800H esok)" if prov else "")]
    if demo:
        L.append("[MOD DEMO — DATA SINTETIK, BUKAN PESAKIT SEBENAR]")
    if stale:
        L.append(f"[AMARAN: DATA LAPUK — {stale_reason or 'synchronisation terakhir gagal'}. Angka di bawah mungkin tidak lengkap.]")
    L += ["", "1. RINGKASAN NOTIFIKASI", f"• Jumlah notifikasi hari ini: {len(T)} kes", f"• Notifikasi baharu sejak kemas kini terakhir: {new_since} kes",
          f"• Perbandingan dengan semalam ({len(Y)} kes): {change(len(T), len(Y))}",
          f"• Penyakit dengan notifikasi tertinggi: {table[0]['disease'] + ' (' + str(table[0]['today']) + ' kes)' if table and table[0]['today'] else 'Tiada notifikasi hari ini'}"]
    if reconciled:
        L.append(f"• Rekonsiliasi: {reconciled} notifikasi 2330H–2400H semalam dimasukkan pada sync 0800H.")
    L += ["", "2. PECAHAN NOTIFIKASI MENGIKUT PENYAKIT", "Penyakit | Hari ini | Semalam | ME semasa | Kumulatif tahun"]
    L += [f"{r['disease']} | {r['today']} | {r['yesterday']} | {r['week']} | {r['ytd']}" for r in table] or ["Tiada notifikasi dalam tempoh ini."]
    L += ["", "3. STATUS PENDAFTARAN DAN TINDAKAN (notifikasi hari ini)", f"• Kes belum didaftarkan: {sT['reg']}", f"• Kes belum disiasat: {sT['inv']}",
          f"• Kes tanpa tindakan direkodkan: {sT['noact']}", f"• Kes melebihi tempoh tindakan: {sT['ovd']}", f"• Kes selesai tindakan: {sT['done']}",
          f"• Tunggakan 30 hari sebelumnya: belum daftar {sB['reg']}, tanpa tindakan {sB['noact']}, melebihi tempoh {sB['ovd']}",
          "  (Nota: 'tanpa tindakan' merangkumi kes melebihi tempoh; kategori boleh bertindih.)",
          "", "4. ANALISIS EPIDEMIOLOGI",
          f"• Masa: {len(l7)} notifikasi dalam 7 hari terakhir berbanding {len(p7)} dalam 7 hari sebelumnya — {change(len(l7), len(p7))}. (Berdasarkan tarikh notifikasi, bukan onset.)",
          f"• Tempat (ME semasa): mukim tertinggi — {top(Counter(c.get('mukim') for c in W if c.get('mukim')))}; lokaliti tertinggi — {top(Counter(c['locality'] for c in W if c.get('locality')))}.",
          f"• Individu (ME semasa): kumpulan umur tertinggi — {top(Counter(c['age_group'] for c in W))}; lelaki {sex.get('M', 0)}, perempuan {sex.get('F', 0)}, tidak diketahui {sex.get('U', 0)}.",
          f"• Perubahan berbanding baseline: {'; '.join(a['trigger'] for a in stat) if stat else 'tiada isyarat statistik melebihi baseline.'}",
          f"• Memerlukan perhatian: {'; '.join(a['disease_name'] + ' – ' + (a.get('locality') or a.get('mukim') or 'Daerah') for a in act) if act else 'tiada.'}",
          "", "5. AMARAN AWAL WABAK ATAU KLUSTER"]
    L += [f"{i + 1}) [{SEV[a['severity']]}] {a['disease_name']} — {a.get('locality') or ('Mukim ' + a['mukim'] if a.get('mukim') else 'Daerah')}: {a['case_count']} kes. Sebab: {a['trigger']}. Status: {AST[a['status']]}." for i, a in enumerate(act)] or ["Tiada amaran aktif."]
    L += ["", "6. KES ATAU KEJADIAN BERKEPENTINGAN"]
    L += [f"• {c['disease_name']} ({c['case_classification']}) — {c['case_ref']}, {c.get('mukim') or 'mukim tidak diketahui'}, dinotifikasi {fmt_dt(c.get('notified_at'))}." for c in imp] or ["Tiada kes penyakit keutamaan kritikal dalam 72 jam terakhir."]
    L += ["", "7. CADANGAN TINDAKAN", *[f"• {r}" for r in recs], "  (Cadangan dijana daripada peraturan penyakit yang dikonfigurasi; tindakan kawalan khusus hanya selepas verifikasi.)",
          "", "8. STATUS DATA", f"• Masa synchronisation terakhir: {fmt_dt(iso(sync_at)) if sync_at else 'Tiada'}",
          f"• Kelengkapan data (skor 30 hari): {str(dq_score) + '%' if dq_score is not None else 'Tidak tersedia'}",
          f"• Maklumat belum tersedia (30 hari): onset {miss_on} kes; lokaliti {miss_loc} kes; geokod belum/perlu disahkan {no_geo} kes.",
          f"• Isu teknikal: {(stale_reason or 'synchronisation gagal') if stale else 'Tiada'}", "", "9. KESIMPULAN"]
    urgent = sum(1 for a in act if a["status"] == "new" or a["severity"] == "critical")
    L.append(f"{len(T)} notifikasi diterima hari ini. " + (f"{urgent} amaran memerlukan semakan segera. " if urgent else "Tiada amaran baharu memerlukan semakan segera. ")
             + (f"{sT['ovd'] + sB['ovd']} kes melebihi tempoh tindakan perlu disemak. " if sT["ovd"] + sB["ovd"] else "")
             + "Amaran awal ialah isyarat surveilans dan bukan pengisytiharan wabak; pengesahan oleh pegawai epidemiologi diperlukan.")
    L += ["", f"Dijana: {fmt_dt(iso(now))} oleh EpiWatch PKD (deterministik daripada rekod pangkalan data)."]
    wa = ["*LAPORAN HARIAN SURVELAN PKD SEGAMAT*"] + (["_(DEMO — data sintetik)_"] if demo else [])
    wa += ["", f"Tarikh: {fmt_date(date)}", f"ME: {w['week']}/{w['year']}", f"Kemas kini: {slot or '-'}{' (sementara)' if prov else ''}", "", "*1. NOTIFIKASI HARI INI*", f"Jumlah: {len(T)} kes", ""]
    tt = [r for r in table if r["today"]]
    wa += [f"- {short(r['code'])}: {r['today']}" for r in tt[:6]] + ([f"- Lain-lain: {sum(r['today'] for r in tt[6:])}"] if tt[6:] else [])
    wa += ["", "*2. STATUS TINDAKAN*", f"- Belum daftar: {sT['reg']}", f"- Belum diambil tindakan: {sT['noact']}", f"- Tindakan melebihi tempoh: {sT['ovd']}", f"- Selesai tindakan: {sT['done']}"]
    if sB["reg"] + sB["ovd"]:
        wa.append(f"- Tunggakan sebelum ini: {sB['reg']} belum daftar, {sB['ovd']} melebihi tempoh")
    wa += ["", "*3. AMARAN AWAL WABAK*"]
    wa += [f"- {'Wabak disahkan' if a['status'] == 'confirmed' else '1 amaran'} {'peningkatan kes' if a['method'] == 'statistical' else 'kemungkinan kluster'} {short(a['disease'])}{' (' + a['mukim'] + ')' if a.get('mukim') else ''}" for a in act] or ["- Tiada amaran aktif"]
    nxt = {"0800H": "1300H", "1300H": "1700H", "1700H": "2330H"}.get(slot or "", "0800H")
    wa += ["", "*4. TINDAKAN SUSULAN*", "- Verifikasi kes dan lokaliti terlibat.", "- Semak kes tertunggak.", "- Siasatan lanjut mengikut keperluan.", "", "*5. KEMAS KINI SETERUSNYA*", nxt]
    return {"date": date, "epiweek": f"ME {w['week']}/{w['year']}", "generated_at": iso(now), "sync_time": iso(sync_at) if sync_at else None, "slot": slot,
            "provisional": prov, "stale": stale, "text": "\n".join(L), "whatsapp": "\n".join(wa),
            "table": [{k: r[k] for k in ("disease", "today", "yesterday", "week", "ytd")} for r in table]}


def build_weekly(cases, alerts, rules: dict, year: int, week: int, now: float, demo: bool) -> dict:
    name = lambda k: rules.get(k, {}).get("name_ms", k)  # noqa: E731
    s, e = epi_week_range(year, week)
    pw = epi_week(add_days(s, -1))
    ps, pe = epi_week_range(pw["year"], pw["week"])
    ls, le = epi_week_range(year - 1, min(week, 52))
    valid = [c for c in cases if c["registration_status"] != "duplicate"]
    within = lambda a, b: [c for c in valid if nd(c) and a <= nd(c) <= b]  # noqa: E731
    cur, pv, ly, cum = within(s, e), within(ps, pe), within(ls, le), within(week1_start(year).isoformat(), e)
    has_ly = any(nd(c) and nd(c) <= le for c in valid)
    n = lambda arr, k: sum(1 for c in arr if c["disease"] == k)  # noqa: E731
    table = sorted(({"disease": name(k), "this_week": n(cur, k), "prev_week": n(pv, k), "same_week_last_year": n(ly, k) if has_ly else None, "cumulative": n(cum, k)}
                    for k in {c["disease"] for c in cur + pv}), key=lambda r: -r["this_week"])
    wk = [a for a in alerts if s <= kl_date(a["detected_at"]) <= e]
    L = ["LAPORAN MINGGUAN SURVELAN PENYAKIT BERJANGKIT", "PKD: Segamat", f"Minggu Epidemiologi: ME {week}/{year} ({fmt_date(s)} – {fmt_date(e)})"]
    L += ["[MOD DEMO — DATA SINTETIK]"] if demo else []
    L += ["", "1. RINGKASAN", f"• Jumlah notifikasi ME {week}: {len(cur)} kes (ME sebelumnya: {len(pv)}; ME sama tahun lepas: {len(ly) if has_ly else 'tiada data'})",
          f"• Kumulatif ME 1–{week}/{year}: {len(cum)} kes", "", "2. MENGIKUT PENYAKIT", "Penyakit | ME semasa | ME sebelumnya | ME sama tahun lepas | Kumulatif"]
    L += [f"{r['disease']} | {r['this_week']} | {r['prev_week']} | {r['same_week_last_year'] if r['same_week_last_year'] is not None else '-'} | {r['cumulative']}" for r in table]
    L += ["", "3. TABURAN MENGIKUT MUKIM", *[f"• {k}: {v}" for k, v in Counter(c.get('mukim') or 'Tidak diketahui' for c in cur).most_common(5)]]
    L += ["", "4. AMARAN AWAL DALAM MINGGU INI", *([f"• {a['code']} {a['disease_name']} — {a.get('locality') or a.get('mukim') or 'Daerah'} ({a['case_count']} kes) — {AST[a['status']]}" for a in wk] or ["• Tiada"])]
    L += ["", f"Dijana: {fmt_dt(iso(now))} oleh EpiWatch PKD. Trend berdasarkan tarikh notifikasi."]
    return {"year": year, "week": week, "start": s, "end": e, "generated_at": iso(now), "text": "\n".join(L), "table": table}
