from app.db import SessionLocal
from app.epiweek import KL
from app.models import Case, SyncRun, User
from app.security import hash_password
from app.services import sync as sync_mod
from app.services.reports import build_daily

from .conftest import login


def test_unauthenticated_and_csrf(client):
    assert client.get("/api/cases").status_code == 401
    login(client, "epid.demo")
    assert client.post("/api/sync/run").status_code == 403  # no CSRF header


def test_role_based_access(client):
    login(client, "pkd.demo")
    assert client.get("/api/cases").status_code == 403
    assert client.get("/api/gis/cases").json()["mode"] == "aggregate"
    assert client.get("/api/dashboard").status_code == 200
    login(client, "admin.demo")
    assert client.get("/api/cases").status_code == 403
    assert client.get("/api/users").status_code == 200


def test_only_epidemiologist_confirms_outbreak(client):
    h = login(client, "cdc.demo")
    a = next(x for x in client.get("/api/alerts").json() if x["status"] == "new")
    assert client.post(f"/api/alerts/{a['id']}/transition", json={"to": "acknowledged"}, headers=h).status_code == 200
    assert client.post(f"/api/alerts/{a['id']}/transition", json={"to": "under_verification"}, headers=h).status_code == 200
    assert client.post(f"/api/alerts/{a['id']}/transition", json={"to": "confirmed"}, headers=h).status_code == 403
    h = login(client, "epid.demo")
    r = client.post(f"/api/alerts/{a['id']}/transition", json={"to": "confirmed"}, headers=h)
    assert r.status_code == 200 and r.json()["outbreak_id"].startswith("WBK-SGT-")


def test_dashboard_counts_reconcile_with_case_listing(client):
    login(client, "epid.demo")
    for scope in ("today", "7d", "30d"):
        for k in client.get(f"/api/dashboard?scope={scope}").json()["kpis"]:
            if not k["filter"]:
                continue
            params = {key: (str(val).lower() if isinstance(val, bool) else val) for key, val in k["filter"].items()}
            assert client.get("/api/cases", params=params).json()["total"] == k["value"], k["key"]


def test_workflow_is_local_and_audited(client):
    h = login(client, "epid.demo")
    c = client.get("/api/cases", params={"status": "pending_registration"}).json()["items"][0]
    r = client.patch(f"/api/cases/{c['id']}/workflow", json={"registration_status": "registered", "note": "disemak"}, headers=h).json()
    assert r["registration_status"] == "registered" and "registration_status" in r["local_fields"] and r["notes"][-1]["note"] == "disemak"


def test_sync_overlap_failure_and_stale_data(client, monkeypatch):
    with SessionLocal() as db:
        n0 = db.query(Case).count()
        db.add(SyncRun(trigger="scheduled", mode="D", status="running"))
        db.commit()
        assert sync_mod.run_sync(db).status == "skipped"
        db.query(SyncRun).filter(SyncRun.status == "running").update({"status": "failed"})
        db.commit()

        class Broken:
            def fetch(self, since, until):
                raise ConnectionError("source down")

        monkeypatch.setattr(sync_mod, "get_adapter", lambda: Broken())
        r = sync_mod.run_sync(db)
        assert r.status == "failed" and "source down" in r.error
        assert db.query(Case).count() == n0  # last good data retained, never zeroed
        assert sync_mod.status(db)["stale"] is True
        monkeypatch.undo()
        assert sync_mod.run_sync(db).status == "success"
        assert sync_mod.status(db)["stale"] is False


def test_import_ignores_identifiers_and_flags_duplicates(client):
    h = login(client, "epid.demo")
    csv = "No Notifikasi,Penyakit,Tarikh Notifikasi,Umur,Nama Pesakit,No KP\nT-1,Denggi,03/12/2026 10:15,25,ALI,X\nT-1,Denggi,03/12/2026 10:15,25,ALI,X\nT-2,Penyakit X,,40,B,Y\n"
    p = client.post("/api/import/preview", files={"file": ("t.csv", csv, "text/csv")}, headers=h).json()
    assert p["valid"] == 2 and p["duplicates_in_file"] == 1 and set(p["ignored_identifier_columns"]) == {"Nama Pesakit", "No KP"}
    assert client.post("/api/import/commit", json={"token": p["token"]}, headers=h).json()["inserted"] == 2


def test_login_lockout():
    from fastapi.testclient import TestClient

    from app.main import app
    with SessionLocal() as db:
        db.add(User(username="lock.test", full_name="Lock", role="ppka", password_hash=hash_password("Correct-pass-123")))
        db.commit()
    with TestClient(app) as c:
        for _ in range(5):
            assert c.post("/api/auth/login", json={"username": "lock.test", "password": "wrong"}).status_code == 401
        assert c.post("/api/auth/login", json={"username": "lock.test", "password": "Correct-pass-123"}).status_code == 423


def test_2330_report_is_provisional_and_missing_timestamps_not_late():
    from datetime import datetime
    t = datetime(2026, 12, 3, 23, 30, tzinfo=KL).timestamp()
    rep = build_daily([], [], {}, "2026-12-03", t, t, False, None, None, True)
    assert rep["provisional"] and "SEMENTARA" in rep["text"] and "LAPORAN HARIAN SURVELAN PENYAKIT BERJANGKIT" in rep["text"]
