import csv
import io

from openpyxl import Workbook
from openpyxl.styles import Font

HEADER = ["ID kes", "ID notifikasi", "No. daftar", "Penyakit", "Klasifikasi", "Umur", "Kumpulan umur", "Jantina", "Mukim", "Lokaliti", "Institusi", "Fasiliti",
          "Tarikh onset", "Masa notifikasi", "Masa diterima", "Status daftar", "Status siasatan", "Dokumentasi tindakan", "Pegawai", "Tarikh akhir tindakan",
          "Melebihi tempoh", "ID wabak", "Isu kualiti data"]


def rows(cases: list[dict]) -> list[list]:
    return [[c["case_ref"], c["notification_id"], c.get("registration_no"), c["disease_name"], c["case_classification"], c.get("age"), c["age_group"], c["sex"],
             c.get("mukim"), c.get("locality"), c.get("institution"), c.get("facility"), c.get("onset_date"), c.get("notified_at"), c.get("received_at"),
             c["registration_status"], c["investigation_status"], c["action_documentation"], c.get("assigned_officer"), c.get("action_deadline"),
             "Ya" if c["overdue"] else "Tidak", c.get("outbreak_id"), "; ".join(c["dq_flags"])] for c in cases]


def to_xlsx(cases: list[dict], title: str) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Senarai Kes"
    ws.append([title])
    ws["A1"].font = Font(bold=True)
    ws.append(HEADER)
    for c in ws[2]:
        c.font = Font(bold=True)
    for r in rows(cases):
        ws.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def to_csv(cases: list[dict], title: str) -> bytes:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow([title])
    w.writerow(HEADER)
    w.writerows(rows(cases))
    return ("﻿" + buf.getvalue()).encode("utf-8")


def report_pdf(text: str) -> bytes:
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer
    from xml.sax.saxutils import escape
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=40, rightMargin=40, topMargin=40, bottomMargin=40, title="Laporan Survelan EpiWatch PKD")
    st = getSampleStyleSheet()
    flow = []
    for i, line in enumerate(text.replace("≥", ">=").replace("→", "->").split("\n")):
        if not line.strip():
            flow.append(Spacer(1, 6))
            continue
        style = st["Title"] if i == 0 else st["Heading4"] if line[:2].strip().rstrip(".").isdigit() and line.isupper() else st["BodyText"]
        flow.append(Paragraph(escape(line), style))
    doc.build(flow)
    return buf.getvalue()
