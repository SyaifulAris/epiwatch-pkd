"""Dedicated scheduler process (run as module app.worker). Runs the 4x-daily synchronisation even when no dashboard is open."""
import logging
import threading

from app.config import get_settings
from app.db import Base, engine
from app.main import ensure_rules
from app.services import scheduler

if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    if get_settings().AUTO_CREATE_TABLES:
        Base.metadata.create_all(engine)
    ensure_rules()
    sched = scheduler.start()
    for job in sched.get_jobs():
        logging.info("scheduled %s next=%s", job.id, job.next_run_time)
    try:
        threading.Event().wait()
    except KeyboardInterrupt:
        pass
    finally:
        scheduler.shutdown()
