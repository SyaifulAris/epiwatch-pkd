from datetime import datetime, timedelta

from app.adapters.base import SourceAdapter
from app.config import get_settings
from app.services.synthetic import KL, records_between


class DemoAdapter(SourceAdapter):
    """Mode D — synthetic source. Incremental retrieval with reconciliation of the previous N days."""
    mode, name = "D", "demo-synthetic"

    def fetch(self, since, until: datetime) -> list[dict]:
        days = get_settings().SYNC_RECONCILE_DAYS
        start = (since or until - timedelta(days=days)) - timedelta(days=days)
        return records_between(start, until, until.astimezone(KL).date())
