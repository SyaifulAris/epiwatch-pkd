"""Source-system adapters. Priority: A official integration > B approved read-only automation > C manual import > D demo.
Adapters only READ. They never modify, delete, register or update records in eNotifikasi."""
from abc import ABC, abstractmethod
from datetime import datetime


class AdapterError(Exception):
    pass


class AdapterNotConfigured(AdapterError):
    pass


class AuthenticationFailed(AdapterError):
    pass


class InterfaceChanged(AdapterError):
    pass


class SourceAdapter(ABC):
    mode: str = "D"
    name: str = "base"

    @abstractmethod
    def fetch(self, since: datetime | None, until: datetime) -> list[dict]:
        """Return normalised source records (EpiWatch field names) received in (since, until], plus
        records inside the reconciliation window so that later source updates are captured."""


class ManualOnlyAdapter(SourceAdapter):
    mode, name = "C", "manual-import"

    def fetch(self, since, until):
        raise AdapterNotConfigured("Mod C: tiada sambungan automatik. Gunakan Import manual (Excel/CSV/JSON) daripada eksport yang dibenarkan.")


def get_adapter() -> SourceAdapter:
    from app.config import get_settings
    s = get_settings()
    if s.DATA_SOURCE_MODE == "A":
        from app.adapters.official_api import OfficialApiAdapter
        return OfficialApiAdapter(s)
    if s.DATA_SOURCE_MODE == "B":
        from app.adapters.playwright_readonly import PlaywrightReadOnlyAdapter
        return PlaywrightReadOnlyAdapter(s)
    if s.DATA_SOURCE_MODE == "C":
        return ManualOnlyAdapter()
    from app.adapters.demo import DemoAdapter
    return DemoAdapter()
