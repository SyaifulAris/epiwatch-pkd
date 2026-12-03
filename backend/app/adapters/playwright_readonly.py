"""Mode B — approved READ-ONLY browser automation (Playwright). DISABLED unless ALL conditions hold:
  * ENOTIFIKASI_INTEGRATION_ENABLED=true and DATA_SOURCE_MODE=B
  * ENOTIFIKASI_APPROVAL_REF set (written approval from the MOH/eNotifikasi system administrator)
  * the URL uses HTTPS (credentials are never sent over HTTP)
  * a VERIFIED selectors file and field-map file are supplied (selectors are never guessed)
Safety: one login attempt per run; any authentication failure locks the adapter for ENOTIFIKASI_LOCKOUT_HOURS to avoid
account lockout; CAPTCHA/MFA prompts stop the run (never bypassed); unexpected page structure stops the run; only
records within the district's authorised scope (the officer's own access) are read; nothing is modified in the source.
"""
import json
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app.adapters.base import AdapterError, AdapterNotConfigured, AuthenticationFailed, InterfaceChanged, SourceAdapter
from app.services.importer import build_preview, read_table

REQUIRED_SELECTORS = ["username", "password", "submit", "logged_in_marker", "export_page_url", "export_button", "from_date", "to_date"]
BLOCKERS = ["captcha", "recaptcha", "g-recaptcha", "otp", "one-time", "kod pengesahan"]


class PlaywrightReadOnlyAdapter(SourceAdapter):
    mode, name = "B", "approved-readonly-automation"

    def __init__(self, s):
        self.s = s

    def _guard(self):
        s = self.s
        if not s.ENOTIFIKASI_INTEGRATION_ENABLED:
            raise AdapterNotConfigured("Mod B dimatikan (ENOTIFIKASI_INTEGRATION_ENABLED=false).")
        if not s.ENOTIFIKASI_APPROVAL_REF:
            raise AdapterNotConfigured("Mod B memerlukan rujukan kelulusan bertulis pentadbir sistem eNotifikasi (ENOTIFIKASI_APPROVAL_REF).")
        if not s.ENOTIFIKASI_URL.lower().startswith("https://"):
            raise AdapterError("URL eNotifikasi bukan HTTPS — kelayakan TIDAK dihantar. Sahkan URL HTTPS rasmi dengan pentadbir sistem.")
        if not (s.ENOTIFIKASI_USERNAME and s.ENOTIFIKASI_PASSWORD):
            raise AdapterNotConfigured("Kelayakan akaun yang dibenarkan belum dikonfigurasi di pelayan.")
        if not (s.ENOTIFIKASI_SELECTORS_FILE and Path(s.ENOTIFIKASI_SELECTORS_FILE).exists() and s.ENOTIFIKASI_FIELD_MAP_FILE):
            raise AdapterNotConfigured("Pemilih halaman dan pemetaan medan yang DISAHKAN belum dibekalkan (status: belum disahkan).")
        sel = json.loads(Path(s.ENOTIFIKASI_SELECTORS_FILE).read_text(encoding="utf-8"))
        missing = [k for k in REQUIRED_SELECTORS if not sel.get(k)]
        if missing:
            raise AdapterNotConfigured(f"Pemilih belum disahkan: {missing}")
        return sel, json.loads(Path(s.ENOTIFIKASI_FIELD_MAP_FILE).read_text(encoding="utf-8"))

    def _lock_check(self):
        from app.db import SessionLocal
        from app.models import SourceState
        with SessionLocal() as db:
            st = db.get(SourceState, "enotifikasi_auth")
            until = (st.value or {}).get("locked_until") if st else None
            if until and datetime.fromisoformat(until) > datetime.now(timezone.utc):
                raise AuthenticationFailed(f"Adapter dikunci selepas kegagalan log masuk sehingga {until} untuk mengelakkan akaun dikunci. Semak kelayakan dan set semula secara manual.")

    def _lock(self, reason: str):
        from app.db import SessionLocal
        from app.models import SourceState
        with SessionLocal() as db:
            until = (datetime.now(timezone.utc) + timedelta(hours=self.s.ENOTIFIKASI_LOCKOUT_HOURS)).isoformat()
            st = db.get(SourceState, "enotifikasi_auth") or SourceState(key="enotifikasi_auth", value={})
            st.value = {"locked_until": until, "reason": reason}
            db.merge(st)
            db.commit()

    def fetch(self, since, until: datetime) -> list[dict]:
        sel, mapping = self._guard()
        self._lock_check()
        try:
            from playwright.sync_api import sync_playwright
        except ImportError as e:
            raise AdapterNotConfigured("Playwright tidak dipasang (requirements-playwright.txt).") from e
        s = self.s
        frm = (since or until - timedelta(days=s.SYNC_RECONCILE_DAYS)) - timedelta(days=s.SYNC_RECONCILE_DAYS)
        with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
            browser = p.chromium.launch(headless=True)
            ctx = browser.new_context(accept_downloads=True, ignore_https_errors=False)
            page = ctx.new_page()
            try:
                resp = page.goto(s.ENOTIFIKASI_URL, timeout=60_000)
                if not page.url.lower().startswith("https://") or resp is None or resp.status >= 400:
                    raise AdapterError("Halaman log masuk tidak dapat dicapai melalui HTTPS — dihentikan.")
                html = page.content().lower()
                if any(b in html for b in BLOCKERS):
                    raise InterfaceChanged("CAPTCHA/MFA dikesan — automasi dihentikan (tidak akan dipintas).")
                for k in ("username", "password", "submit"):
                    if page.locator(sel[k]).count() != 1:
                        raise InterfaceChanged(f"Struktur halaman log masuk berubah ({k}) — dihentikan.")
                page.fill(sel["username"], s.ENOTIFIKASI_USERNAME)
                page.fill(sel["password"], s.ENOTIFIKASI_PASSWORD)
                page.click(sel["submit"])  # single attempt only
                page.wait_for_load_state("networkidle", timeout=60_000)
                if page.locator(sel["logged_in_marker"]).count() == 0:
                    self._lock("login_failed")
                    raise AuthenticationFailed("Log masuk gagal — tiada cubaan berulang; adapter dikunci untuk mengelakkan akaun dikunci.")
                page.goto(sel["export_page_url"], timeout=60_000)
                page.fill(sel["from_date"], frm.strftime(sel.get("date_format", "%d/%m/%Y")))
                page.fill(sel["to_date"], until.strftime(sel.get("date_format", "%d/%m/%Y")))
                with page.expect_download(timeout=120_000) as dl:
                    page.click(sel["export_button"])  # read-only export of the officer's authorised scope
                path = Path(tmp) / dl.value.suggested_filename
                dl.value.save_as(path)
                columns, rows = read_table(path.name, path.read_bytes())
            finally:
                ctx.close()
                browser.close()
        missing = [v for v in mapping.values() if v and v not in columns]
        if missing:
            raise InterfaceChanged(f"Lajur eksport berubah/tidak dijumpai: {missing} — dihentikan.")
        prev = build_preview("enotifikasi-export", columns, rows, mapping, set(), s.DISTRICT)
        return [dict(r, source="enotifikasi") for r in prev["records"] if (r.get("district") or s.DISTRICT) == s.DISTRICT]
