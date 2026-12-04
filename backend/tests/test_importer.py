"""Mode C import of eNotifikasi-style exports: title rows, HTML-table .xls, Malay status values, combined coordinates."""
from app.services.importer import INV, REG, _status, auto_map, build_preview, parse_dt, read_table

HTML_XLS = """<html><body><h3>SENARAI NOTIFIKASI (DATA UJIAN SINTETIK)</h3><table border=1>
<tr><th>Bil</th><th>No. Notifikasi</th><th>Nama Pesakit</th><th>No. KP</th><th>Penyakit</th><th>Tarikh Notifikasi</th><th>Daerah</th>
<th>Mukim</th><th>Lokaliti</th><th>Status Pendaftaran</th><th>Status Siasatan</th><th>Koordinat</th></tr>
<tr><td>1</td><td>T1</td><td>UJIAN</td><td>000000-00-0000</td><td>Demam Denggi</td><td>03/12/2026 02:35 PM</td><td>SEGAMAT</td>
<td>LABIS</td><td>TAMAN UJIAN</td><td>Belum Daftar</td><td>Belum Siasat</td><td>2.38510, 103.02130</td></tr>
<tr><td>2</td><td>T2</td><td>UJIAN</td><td>000000-00-0000</td><td>Hand, Foot &amp; Mouth Disease</td><td>3-Dis-2026 09:00</td><td>SEGAMAT</td>
<td>BULOH KASAP</td><td>KG. PAYA JAKAS</td><td>Tidak Didaftar</td><td>Dalam Siasatan</td><td></td></tr>
<tr><td>3</td><td>T3</td><td>UJIAN</td><td>0</td><td>Food Poisoning</td><td>03/12/2026 08:00</td><td>TANGKAK</td><td>GRISEK</td><td>X</td><td>Daftar</td><td>Selesai</td><td></td></tr>
</table></body></html>"""


def test_status_values():
    assert _status("Belum Daftar", True, REG) == "pending"
    assert _status("Tidak Didaftar", True, REG) == "rejected"
    assert _status("Telah Didaftar", True, REG) == "registered"
    assert _status("Belum Selesai", True, INV) == "not_started"
    assert _status("Dalam Siasatan", True, INV) == "in_progress"
    assert _status("Tutup", True, INV) == "completed"


def test_dates():
    assert parse_dt("03/12/2026 02:35 PM").isoformat() == "2026-12-03T14:35:00+08:00"
    assert parse_dt("3 Dis 2026").date().isoformat() == "2026-12-03"
    assert parse_dt("31/02/2026") is None


def test_html_xls_export():
    cols, rows = read_table("senarai.xls", HTML_XLS.encode())
    assert cols[1] == "No. Notifikasi" and len(rows) == 3
    m = auto_map(cols)
    assert m["coordinates"] == "Koordinat" and m["district"] == "Daerah"
    pv = build_preview("senarai.xls", cols, rows, m, set(), "Segamat")
    assert set(pv["ignored_identifier_columns"]) == {"Nama Pesakit", "No. KP"}
    assert pv["valid"] == 2 and "daerah lain" in pv["errors"][0]["message"]
    r1, r2 = pv["records"]
    assert (r1["lat"], r1["lng"], r1["mukim"], r1["registration_status"], r1["action_documentation"]) == (2.3851, 103.0213, "Labis", "pending", "no_documented")
    assert (r2["disease"], r2["locality"], r2["registration_status"], r2["investigation_status"], r2["action_documentation"]) == ("HFMD", "Kg. Paya Jakas", "rejected", "in_progress", "documented")


def test_enotifikasi_xls_export():
    """Binary .xls with eNotifikasi column codes (synthetic values) is read and mapped without manual mapping."""
    import datetime
    import io

    import xlwt

    wb = xlwt.Workbook()
    ws = wb.add_sheet("S")
    cols = ["NofNo", "NofSt", "NofDt", "DiagTypCd", "ICDCd1", "RsdMukimCd", "RsdLatitud", "RsdLngitud", "RsdCountyCd", "RegNofDt", "PatAdmDt", "Gdr"]
    for c, h in enumerate(cols):
        ws.write(0, c, h)
    dfmt = xlwt.easyxf(num_format_str="dd/mm/yyyy hh:mm")
    t = datetime.datetime(2026, 12, 3, 14, 35)
    rows = [["N1", "NEW", t, "", "A90", "06", 2.3851, 103.0213, "0108", "", "", "L"],
            ["N2", "NOF", t, "HFMD", "B08.4", "02", 2.5531, 102.7642, "0108", t, t, "P"],
            ["N3", "IGN", t, "XYZ", "A27.9", "01", "", "", "0108", t, "", "P"]]
    for r, row in enumerate(rows, 1):
        for c, v in enumerate(row):
            ws.write(r, c, v, dfmt) if isinstance(v, datetime.datetime) else ws.write(r, c, v)
    buf = io.BytesIO()
    wb.save(buf)
    cols_, data = read_table("abc-download.xls", buf.getvalue())
    m = auto_map(cols_)
    assert m["notification_id"] == "NofNo" and m["icd10"] == "ICDCd1" and m["lat"] == "RsdLatitud"
    pv = build_preview("abc-download.xls", cols_, data, m, set(), "Segamat")
    assert pv["valid"] == 3, pv["errors"]
    r1, r2, r3 = pv["records"]
    assert r1["notified_at"] == "2026-12-03T14:35:00+08:00" and r1["disease"] == "DENGUE" and r1["registration_status"] == "pending" and r1["action_documentation"] == "no_documented"
    assert r2["disease"] == "HFMD" and r2["registration_status"] == "pending" and r2["action_documentation"] == "documented" and r2["admitted"] is True and r2["sex"] == "F"
    assert r3["disease"] == "LEPTO" and r3["registration_status"] == "rejected" and r3["lat"] is None
