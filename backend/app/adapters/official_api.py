"""Mode A — official, authorised system-to-system integration.
The endpoint, authentication scheme and field names MUST be supplied by the eNotifikasi system administrator.
Nothing is guessed: if any element is missing the adapter refuses to run (status: pending verification)."""
import json
from datetime import datetime

import httpx

from app.adapters.base import AdapterError, AdapterNotConfigured, AuthenticationFailed, InterfaceChanged, SourceAdapter
from app.services.importer import build_preview


class OfficialApiAdapter(SourceAdapter):
    mode, name = "A", "official-api"

    def __init__(self, s):
        self.s = s

    def fetch(self, since: datetime | None, until: datetime) -> list[dict]:
        s = self.s
        if not s.ENOTIFIKASI_INTEGRATION_ENABLED:
            raise AdapterNotConfigured("Integrasi dimatikan (ENOTIFIKASI_INTEGRATION_ENABLED=false).")
        if not (s.ENOTIFIKASI_API_BASE_URL and s.ENOTIFIKASI_API_NOTIFICATIONS_PATH and s.ENOTIFIKASI_API_TOKEN and s.ENOTIFIKASI_FIELD_MAP_FILE):
            raise AdapterNotConfigured("Mod A belum disahkan: URL, laluan, token dan pemetaan medan rasmi belum dibekalkan oleh pentadbir sistem eNotifikasi.")
        if not s.ENOTIFIKASI_API_BASE_URL.lower().startswith("https://"):
            raise AdapterError("Sambungan bukan HTTPS ditolak — kelayakan tidak dihantar.")
        mapping = json.load(open(s.ENOTIFIKASI_FIELD_MAP_FILE, encoding="utf-8"))
        params = {"until": until.isoformat(), **({"since": since.isoformat()} if since else {}), "district": s.DISTRICT}
        with httpx.Client(timeout=60, verify=True) as c:
            r = c.get(s.ENOTIFIKASI_API_BASE_URL.rstrip("/") + s.ENOTIFIKASI_API_NOTIFICATIONS_PATH, params=params, headers={"Authorization": f"Bearer {s.ENOTIFIKASI_API_TOKEN}"})
        if r.status_code in (401, 403):
            raise AuthenticationFailed("Pengesahan ditolak oleh sistem sumber.")
        r.raise_for_status()
        rows = r.json()
        if not isinstance(rows, list):
            raise InterfaceChanged("Format respons tidak dijangka — dihentikan dengan selamat.")
        columns = sorted({k for o in rows for k in o})
        missing = [v for v in mapping.values() if v and v not in columns]
        if missing:
            raise InterfaceChanged(f"Medan sumber berubah/tidak dijumpai: {missing}")
        prev = build_preview("api", columns, [[o.get(c) for c in columns] for o in rows], mapping, set(), s.DISTRICT)
        return [dict(rec, source="enotifikasi") for rec in prev["records"]]
