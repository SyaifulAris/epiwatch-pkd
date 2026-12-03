from datetime import datetime
from zoneinfo import ZoneInfo

from app.services.scheduler import build_scheduler


def test_four_daily_jobs_in_kuala_lumpur_time():
    jobs = {j.id: j for j in build_scheduler().get_jobs()}
    assert set(jobs) == {"sync-0800", "sync-1300", "sync-1700", "sync-2330"}
    start = datetime(2026, 12, 3, 0, 0, tzinfo=ZoneInfo("Asia/Kuala_Lumpur"))
    for jid, job in jobs.items():
        assert str(job.trigger.timezone) == "Asia/Kuala_Lumpur"
        assert job.trigger.get_next_fire_time(None, start).strftime("%H%M") == jid[-4:]
        assert job.max_instances == 1 and job.coalesce
