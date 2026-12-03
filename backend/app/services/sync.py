"""Synchronisation: incremental retrieval + reconciliation, upsert with change tracking, duplicate flagging,
Early Warning evaluation and report generation. A failed run never deletes or zeroes data."""
import hashlib
import json
import time
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.adapters import get_adapter
from app.config import get_settings
from app.epiweek import KL, epi_week, hour_label, kl_date, to_dt
from app.models import Case, CaseVersion, Report, SyncRun, now_utc
from app.services import ews, reports
from app.services.analytics import data_quality
from app.services.derive import apply_filter
from app.services.store import alerts_list, audit, last_success, load_views, pseudonym, save_alerts

SOURCE_FIELDS = ["disease", "case_classification", "age", "sex", "nationality", "onset_date", "diagnosis_date", "notified_at", "received_at", "facility",
                 "facility_type", "lab_confirmed", "admitted", "outcome", "registration_status", "registration_no", "registered_at", "investigation_status",
                 "first_action_at", "action_documentation", "assigned_officer", "assigned_unit", "investigation_completed_at", "district", "mukim",
                 "locality", "premise_category", "institution", "lat", "lng", "coord_source", "geocode_confidence"]
TS_FIELDS = {"notified_at", "received_at", "registered_at", "first_action_at", "investigation_completed_at"}


def _norm(v):
    return to_dt(v) if v is not None else None


def _hash(rec: dict) -> str:
    return hashlib.sha256(json.dumps({k: str(rec.get(k)) for k in SOURCE_FIELDS}, sort_keys=True).encode()).hexdigest()


def _probable_duplicate(db: Session, rec: dict) -> str | None:
    if not (rec.get("onset_date") and rec.get("age") is not None and rec.get("mukim")):
        return None
    q = select(Case.id, Case.notified_at).where(Case.disease == rec["disease"], Case.sex == rec.get("sex", "U"), Case.age == rec["age"],
                                                Case.onset_date == rec["onset_date"], Case.mukim == rec["mukim"], Case.notification_id != rec["notification_id"])
    n = _norm(rec.get("notified_at"))
    for cid, t in db.execute(q):
        if n is None or t is None or abs((to_dt(t) - n).total_seconds()) <= 7 * 86400:
            return cid
    return None


def upsert_records(db: Session, records: list[dict], run_id: str | None) -> tuple[int, int, int]:
    new = upd = dup = 0
    now = now_utc()
    for rec in records:
        rec = {k: (_norm(v) if k in TS_FIELDS else v) for k, v in rec.items()}
        h = _hash(rec)
        row = db.scalars(select(Case).where(Case.notification_id == rec["notification_id"])).first()
        if row is None:
            yr = kl_date(rec.get("received_at") or now)[:4]
            row = Case(id=rec.get("id") or hashlib.sha1(rec["notification_id"].encode()).hexdigest()[:20], notification_id=rec["notification_id"],
                       case_ref=pseudonym(rec["notification_id"], yr), source=rec.get("source", "enotifikasi"), source_hash=h, first_seen_at=now,
                       first_seen_sync_id=run_id, last_updated_at=now, local_fields=[], notes=[], district=rec.get("district") or get_settings().DISTRICT)
            for k in SOURCE_FIELDS:
                if k in rec and rec[k] is not None:
                    setattr(row, k, rec[k])
            row.probable_duplicate_of = _probable_duplicate(db, rec)
            dup += bool(row.probable_duplicate_of)
            db.add(row)
            db.flush()
            new += 1
        elif row.source_hash != h:
            changed = {}
            for k in SOURCE_FIELDS:
                if k in rec and k not in (row.local_fields or []):
                    old = getattr(row, k)
                    oldc = to_dt(old) if k in TS_FIELDS and old is not None else old
                    if oldc != rec[k]:
                        changed[k] = [str(old) if old is not None else None, str(rec[k]) if rec[k] is not None else None]
                        setattr(row, k, rec[k])
            row.source_hash, row.last_updated_at = h, now
            if changed:
                db.add(CaseVersion(case_id=row.id, sync_run_id=run_id, changed=changed))
                upd += 1
    return new, upd, dup


def evaluate_alerts(db: Session, now_ts: float | None = None) -> list[dict]:
    views, rules = load_views(db, now_ts)
    now = now_ts or time.time()
    alerts, created, _ = ews.merge_alerts(alerts_list(db), ews.detect_signals(views, list(rules.values()), now),
                                          datetime.fromtimestamp(now, timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"))
    save_alerts(db, alerts)
    return created


def status(db: Session) -> dict:
    s = get_settings()
    runs = list(db.scalars(select(SyncRun).order_by(SyncRun.started_at.desc()).limit(10)))
    last = next((r for r in runs if r.status != "running"), None)
    ok = last_success(db)
    now = datetime.now(timezone.utc)
    stale = ok is None or (last is not None and last.status == "failed") or (now - to_dt(ok.started_at)) > timedelta(hours=s.STALE_AFTER_HOURS)
    from app.services.scheduler import next_run_time
    return {"data_mode": "api", "source_mode": s.DATA_SOURCE_MODE, "integration_verified": s.DATA_SOURCE_MODE in ("A", "B") and s.ENOTIFIKASI_INTEGRATION_ENABLED and bool(s.ENOTIFIKASI_APPROVAL_REF),
            "last_success": run_dict(ok) if ok else None, "last_run": run_dict(last) if last else None, "next_scheduled": next_run_time(),
            "stale": stale, "stale_reason": None if not stale else (last.error if last and last.status == "failed" else "Tiada synchronisation berjaya dalam tempoh dijangka."),
            "schedule": ["0800H", "1300H", "1700H", "2330H"], "timezone": s.TIMEZONE}


def run_dict(r: SyncRun) -> dict:
    from app.services.derive import iso
    return {"id": r.id, "trigger": r.trigger, "slot": r.slot, "mode": r.mode, "started_at": iso(r.started_at), "finished_at": iso(r.finished_at) if r.finished_at else None,
            "status": r.status, "new_records": r.new_records, "updated_records": r.updated_records, "duplicates": r.duplicates, "duration_ms": r.duration_ms,
            "error": r.error, "alerts_created": r.alerts_created}


def generate_daily_report(db: Session, run: SyncRun | None) -> dict:
    s = get_settings()
    now = time.time()
    views, rules = load_views(db, now)
    today = datetime.now(KL).date().isoformat()
    st = status(db)
    ok = last_success(db)
    rec = None
    if ok and hour_label(ok.started_at) == "0800H":
        y = (datetime.now(KL) - timedelta(days=1)).replace(hour=23, minute=30, second=0, microsecond=0)
        rec = sum(1 for c in views if c.get("notified_at") and y <= to_dt(c["notified_at"]) < y + timedelta(minutes=30))
    dq = data_quality(apply_filter(views, {"period": "30d"}, today))["score"]
    data = reports.build_daily(views, alerts_list(db), rules, today, now, to_dt(ok.started_at).timestamp() if ok else None, st["stale"], st["stale_reason"], dq,
                               s.DATA_SOURCE_MODE == "D", rec)
    w = epi_week(today)
    db.add(Report(type="daily", date=today, epiweek=f"ME {w['week']}/{w['year']}", slot=data["slot"], provisional=data["provisional"],
                  title=f"Laporan Harian {today} — {data['slot']}", data=data, sync_run_id=run.id if run else None))
    return data


def run_sync(db: Session, trigger: str = "scheduled", slot: str | None = None, attempt: int = 0, user: str = "scheduler") -> SyncRun:
    s = get_settings()
    t0 = time.time()
    lock_from = now_utc() - timedelta(minutes=s.SYNC_LOCK_MINUTES)
    running = db.scalars(select(SyncRun).where(SyncRun.status == "running", SyncRun.started_at >= lock_from)).first()
    if running:  # prevent overlapping synchronisation jobs
        r = SyncRun(trigger=trigger, slot=slot, mode=s.DATA_SOURCE_MODE, status="skipped", finished_at=now_utc(), error="Synchronisation lain sedang berjalan — dielakkan pertindihan.")
        db.add(r)
        db.commit()
        return r
    run = SyncRun(trigger=trigger, slot=slot, mode=s.DATA_SOURCE_MODE, attempt=attempt, status="running")
    db.add(run)
    db.commit()
    try:
        ok = last_success(db)
        since = to_dt(ok.started_at) - timedelta(days=s.SYNC_RECONCILE_DAYS) if ok else None
        records = get_adapter().fetch(since, datetime.now(timezone.utc))
        n, u, d = upsert_records(db, records, run.id)
        run.new_records, run.updated_records, run.duplicates = n, u, d
        run.status = "success"
        db.flush()
        created = evaluate_alerts(db)
        run.alerts_created = len(created)
        run.finished_at, run.duration_ms = now_utc(), int((time.time() - t0) * 1000)
        db.commit()
        generate_daily_report(db, run)
        audit(db, user, "sync", "sync", run.id, f"{trigger} {slot or ''}: baharu {n}, dikemas kini {u}, berganda {d}, amaran {len(created)}")
        db.commit()
    except Exception as e:  # noqa: BLE001 — retain last good data; never report zero because of failure
        db.rollback()
        run = db.get(SyncRun, run.id)
        run.status, run.error = "failed", f"{type(e).__name__}: {e}"[:1000]
        run.finished_at, run.duration_ms = now_utc(), int((time.time() - t0) * 1000)
        audit(db, user, "sync_failed", "sync", run.id, run.error)
        db.commit()
    return run
