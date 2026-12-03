import base64
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

import jwt
import pyotp

from app.config import get_settings

ITER = 390_000
SESSION_COOKIE = "epiwatch_session"
CSRF_COOKIE = "epiwatch_csrf"

ROLE_PERMS: dict[str, set[str]] = {
    "epid": {"view_cases", "edit_workflow", "ack_alert", "verify_alert", "confirm_outbreak", "resolve_alert", "export_line_list",
             "export_aggregate", "view_reports", "edit_rules", "approve_rules", "trigger_sync", "import_data", "view_gis_points",
             "view_analytics", "view_ews", "view_audit"},
    "cdc_mo": {"view_cases", "edit_workflow", "ack_alert", "verify_alert", "export_line_list", "export_aggregate", "view_reports",
               "trigger_sync", "import_data", "view_gis_points", "view_analytics", "view_ews"},
    "ppka": {"view_cases", "edit_workflow", "view_reports", "view_gis_points", "view_analytics", "view_ews"},
    "dho": {"export_aggregate", "view_reports", "view_analytics", "view_ews"},
    "sysadmin": {"manage_users", "edit_rules", "trigger_sync", "view_audit"},
}
ROLES = tuple(ROLE_PERMS)


def can(role: str | None, perm: str) -> bool:
    return bool(role) and perm in ROLE_PERMS.get(role, set())


def hash_password(pw: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, ITER)
    return f"pbkdf2_sha256${ITER}${base64.b64encode(salt).decode()}${base64.b64encode(dk).decode()}"


def verify_password(pw: str, stored: str) -> bool:
    try:
        _, it, salt, h = stored.split("$")
        dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), base64.b64decode(salt), int(it))
        return hmac.compare_digest(dk, base64.b64decode(h))
    except Exception:  # noqa: BLE001
        return False


def password_policy_ok(pw: str) -> bool:
    return len(pw) >= 12 and any(c.isdigit() for c in pw) and any(c.isalpha() for c in pw)


def create_session(user_id: str, role: str) -> str:
    s = get_settings()
    now = datetime.now(timezone.utc)
    return jwt.encode({"sub": user_id, "role": role, "iat": now, "exp": now + timedelta(minutes=s.SESSION_MINUTES), "jti": secrets.token_hex(8)}, s.SECRET_KEY, algorithm="HS256")


def decode_session(token: str) -> dict | None:
    try:
        return jwt.decode(token, get_settings().SECRET_KEY, algorithms=["HS256"])
    except jwt.PyJWTError:
        return None


def new_csrf() -> str:
    return secrets.token_urlsafe(24)


def verify_totp(secret: str | None, code: str | None) -> bool:
    if not secret or not code:
        return False
    return pyotp.TOTP(secret).verify(code.strip(), valid_window=1)
