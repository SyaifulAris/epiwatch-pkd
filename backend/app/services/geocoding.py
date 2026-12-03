"""Approved geocoding via ArcGIS Enterprise or an internally hosted locator (findAddressCandidates).
Identifiable addresses are NOT sent to external services unless GEOCODER_EXTERNAL_ALLOWED=true under the MOH data
governance framework. Random or fabricated coordinates are never generated; low scores are flagged for manual verification."""
from urllib.parse import urlparse

import httpx

from app.config import get_settings

EXTERNAL_HOSTS = ("arcgis.com", "arcgisonline.com", "esri.com")


def geocode(address: str) -> dict | None:
    s = get_settings()
    if not s.GEOCODER_URL:
        return None
    host = urlparse(s.GEOCODER_URL).hostname or ""
    if any(host.endswith(h) for h in EXTERNAL_HOSTS) and not s.GEOCODER_EXTERNAL_ALLOWED:
        raise PermissionError("Geokod luaran tidak dibenarkan untuk alamat pesakit (GEOCODER_EXTERNAL_ALLOWED=false).")
    r = httpx.get(s.GEOCODER_URL.rstrip("/") + "/findAddressCandidates", params={"SingleLine": address, "outSR": 4326, "maxLocations": 1, "f": "json"}, timeout=20)
    r.raise_for_status()
    cands = r.json().get("candidates") or []
    if not cands:
        return {"lat": None, "lng": None, "coord_source": None, "geocode_confidence": None, "geocode_verified": False, "status": "unmatched"}
    c = cands[0]
    score = float(c.get("score", 0)) / 100
    return {"lat": c["location"]["y"], "lng": c["location"]["x"], "coord_source": "address_geocode", "geocode_confidence": round(score, 2),
            "geocode_verified": False, "status": "matched" if score * 100 >= s.GEOCODER_MIN_SCORE else "low_confidence"}
