"""Seed CLI.
  python -m app.seed --demo             # demo users + demo rules + ~400 days of SYNTHETIC notifications
  python -m app.seed --admin admin      # production: create the first System Administrator (password from INITIAL_ADMIN_PASSWORD)
"""
import argparse
import os
import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.db import Base, SessionLocal, engine
from app.main import ensure_rules
from app.models import SyncRun, User
from app.security import hash_password, password_policy_ok
from app.services.synthetic import records_between
from app.services.sync import evaluate_alerts, generate_daily_report, upsert_records

DEMO_USERS = [("epid.demo", "Dr. Demo (Pakar Epidemiologi)", "epid", "Unit Epidemiologi"), ("cdc.demo", "Dr. Demo (MO CDC)", "cdc_mo", "Unit CDC"),
              ("ppka.demo", "Pegawai Demo B (PPKA)", "ppka", "Unit CDC"), ("pkd.demo", "Dr. Demo (Pegawai Kesihatan Daerah)", "dho", "Pengurusan"),
              ("admin.demo", "Pentadbir Sistem Demo", "sysadmin", "Unit ICT")]


def seed_demo(days: int = 400) -> str:
    Base.metadata.create_all(engine)
    ensure_rules()
    pw = os.environ.get("DEMO_PASSWORD") or f"Demo-{secrets.token_hex(4)}-2026"
    with SessionLocal() as db:
        for username, name, role, unit in DEMO_USERS:
            if not db.scalars(select(User).where(User.username == username)).first():
                db.add(User(username=username, full_name=name, role=role, unit=unit, password_hash=hash_password(pw)))
        now = datetime.now(timezone.utc)
        run = SyncRun(trigger="manual", mode="D", status="success", started_at=now, finished_at=now)
        db.add(run)
        db.flush()
        n, u, d = upsert_records(db, records_between(now - timedelta(days=days), now, now.astimezone(timezone(timedelta(hours=8))).date()), run.id)
        run.new_records, run.updated_records, run.duplicates = n, u, d
        db.commit()
        evaluate_alerts(db)
        db.commit()
        generate_daily_report(db, run)
        db.commit()
    return pw


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--demo", action="store_true")
    ap.add_argument("--days", type=int, default=400)
    ap.add_argument("--admin")
    a = ap.parse_args()
    if a.demo:
        print(f"Demo seeded. Demo users {', '.join(u[0] for u in DEMO_USERS)} share the password: {seed_demo(a.days)}")
    if a.admin:
        pw = os.environ.get("INITIAL_ADMIN_PASSWORD", "")
        if not password_policy_ok(pw):
            raise SystemExit("Set INITIAL_ADMIN_PASSWORD (>=12 chars, letters and digits).")
        Base.metadata.create_all(engine)
        ensure_rules()
        with SessionLocal() as db:
            db.add(User(username=a.admin, full_name="System Administrator", role="sysadmin", unit="ICT", password_hash=hash_password(pw)))
            db.commit()
        print(f"Created sysadmin '{a.admin}'. Enable MFA after first login.")
