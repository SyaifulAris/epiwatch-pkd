"""Backend scheduler: synchronisation at 0800H, 1300H, 1700H and 2330H Asia/Kuala_Lumpur, independent of any browser.
Run it in ONE process only (the `scheduler` service in docker-compose); the database run-lock also prevents overlap."""
import logging
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

from app.config import get_settings

log = logging.getLogger("epiwatch.scheduler")
_sched: BackgroundScheduler | None = None


def tz() -> ZoneInfo:
    return ZoneInfo(get_settings().TIMEZONE)


def slot_of(expr: str) -> str:
    m, h = expr.split()[:2]
    return f"{int(h):02d}{int(m):02d}"


def job(trigger: str = "scheduled", slot: str | None = None, attempt: int = 0) -> None:
    from app.db import SessionLocal
    from app.services.sync import run_sync
    s = get_settings()
    with SessionLocal() as db:
        run = run_sync(db, trigger, slot, attempt)
    log.info("sync %s %s -> %s", trigger, slot, run.status)
    if run.status == "failed" and attempt < s.SYNC_MAX_RETRIES and _sched is not None:
        when = datetime.now(tz()) + timedelta(minutes=s.SYNC_RETRY_MINUTES)
        _sched.add_job(job, "date", run_date=when, kwargs={"trigger": "retry", "slot": slot, "attempt": attempt + 1}, id=f"retry-{slot}-{attempt + 1}", replace_existing=True)


def build_scheduler() -> BackgroundScheduler:
    sched = BackgroundScheduler(timezone=tz())
    for expr in [e.strip() for e in get_settings().SYNC_CRONS.split(";") if e.strip()]:
        sched.add_job(job, CronTrigger.from_crontab(expr, timezone=tz()), id=f"sync-{slot_of(expr)}", kwargs={"trigger": "scheduled", "slot": slot_of(expr)},
                      max_instances=1, coalesce=True, misfire_grace_time=1800, replace_existing=True)
    return sched


def start() -> BackgroundScheduler:
    global _sched
    if _sched is None:
        _sched = build_scheduler()
        _sched.start()
    return _sched


def shutdown() -> None:
    global _sched
    if _sched is not None:
        _sched.shutdown(wait=False)
        _sched = None


def next_run_time() -> str:
    now = datetime.now(tz())
    times = [CronTrigger.from_crontab(e.strip(), timezone=tz()).get_next_fire_time(None, now) for e in get_settings().SYNC_CRONS.split(";") if e.strip()]
    return min(times).isoformat()
