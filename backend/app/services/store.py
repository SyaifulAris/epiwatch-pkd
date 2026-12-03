import hashlib
import hmac
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Alert, AuditLog, Case, DiseaseRule, Population, SyncRun
from app.services.derive import derive, iso

CASE_COLS = [c.name for c in Case.__table__.columns if c.name != "source_hash"]


def case_to_dict(m: Case) -> dict:
    out = {}
    for k in CASE_COLS:
        v = getattr(m, k)
        out[k] = iso(v) if isinstance(v, datetime) else v
    out["local_fields"] = list(m.local_fields or [])
    out["notes"] = list(m.notes or [])
    return out


def pseudonym(notification_id: str, received_year: str) -> str:
    h = hmac.new(get_settings().SECRET_KEY.encode(), notification_id.encode(), hashlib.sha256).hexdigest()[:7].upper()
    return f"SGT-{received_year[2:]}-{h}"


def rules_map(db: Session) -> dict[str, dict]:
    return {r.code: r.data for r in db.scalars(select(DiseaseRule))}


def alerts_list(db: Session) -> list[dict]:
    return [a.data for a in db.scalars(select(Alert))]


def save_alerts(db: Session, alerts: list[dict]) -> None:
    existing = {a.id: a for a in db.scalars(select(Alert))}
    for a in alerts:
        row = existing.get(a["id"])
        upd = datetime.fromisoformat(a["updated_at"].replace("Z", "+00:00"))
        if row:
            row.data, row.status, row.updated_at = dict(a), a["status"], upd
        else:
            db.add(Alert(id=a["id"], status=a["status"], disease=a["disease"], updated_at=upd, data=dict(a)))


def last_success(db: Session) -> SyncRun | None:
    return db.scalars(select(SyncRun).where(SyncRun.status == "success").order_by(SyncRun.started_at.desc()).limit(1)).first()


def population(db: Session) -> dict[str, int] | None:
    rows = list(db.scalars(select(Population)))
    if not rows:
        return None
    latest = max(r.year for r in rows)
    return {r.mukim: r.population for r in rows if r.year == latest}


def load_views(db: Session, now: float | None = None) -> tuple[list[dict], dict[str, dict]]:
    now = now or datetime.now(timezone.utc).timestamp()
    rules = rules_map(db)
    ls = last_success(db)
    bbox = get_settings().bbox
    views = [derive(case_to_dict(c), rules, now, bbox, ls.id if ls else None) for c in db.scalars(select(Case))]
    return views, rules


def audit(db: Session, user: str, action: str, entity: str, entity_id: str | None = None, detail: str | None = None, ip: str | None = None) -> None:
    db.add(AuditLog(user=user, action=action, entity=entity, entity_id=entity_id, detail=(detail or "")[:2000], ip=ip))
