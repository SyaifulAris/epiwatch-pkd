import json
import time
from datetime import datetime, timedelta, timezone

import pyotp
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.epiweek import kl_date, to_dt
from app.models import Alert, AuditLog, Case, DiseaseRule, ImportBatch, Report, SyncRun, User, now_utc
from app.security import (CSRF_COOKIE, ROLES, SESSION_COOKIE, can, create_session, decode_session, hash_password, new_csrf, password_policy_ok,
                          verify_password, verify_totp)
from app.services import exports, reports
from app.services.analytics import build_analytics, build_dashboard, data_quality, facility_performance, sort_alerts
from app.services.derive import apply_filter, derive, iso
from app.services.ews import ACTIVE, TRANSITIONS
from app.services.importer import auto_map, build_preview, read_table
from app.services.store import alerts_list, audit, case_to_dict, last_success, load_views, population, rules_map, save_alerts
from app.services.sync import evaluate_alerts, generate_daily_report, run_dict, run_sync, status, upsert_records

router = APIRouter(prefix="/api")
FILTER_KEYS = ("period", "from", "to", "dateField", "disease", "mukim", "locality", "facility", "officer", "status", "search", "newSinceSync", "sort", "ids")


def now_ts() -> float:
    return time.time()


def today() -> str:
    return kl_date(iso(now_ts()))


def user_dict(u: User) -> dict:
    return {"id": u.id, "username": u.username, "full_name": u.full_name, "role": u.role, "unit": u.unit, "active": u.active,
            "mfa_enabled": u.mfa_enabled, "last_login": iso(u.last_login) if u.last_login else None}


def set_session(resp: Response, u: User) -> None:
    s = get_settings()
    resp.set_cookie(SESSION_COOKIE, create_session(u.id, u.role), httponly=True, secure=s.COOKIE_SECURE, samesite="strict", max_age=s.SESSION_MINUTES * 60, path="/")


def current_user(request: Request, response: Response, db: Session = Depends(get_db)) -> User:
    tok = request.cookies.get(SESSION_COOKIE)
    data = decode_session(tok) if tok else None
    if not data:
        raise HTTPException(401, "Sesi tidak sah atau telah tamat")
    u = db.get(User, data["sub"])
    if not u or not u.active:
        raise HTTPException(401, "Akaun tidak aktif")
    set_session(response, u)  # sliding expiry; idle sessions expire after SESSION_MINUTES
    return u


def need(perm: str):
    def dep(u: User = Depends(current_user)) -> User:
        if not can(u.role, perm):
            raise HTTPException(403, "Akses ditolak untuk peranan ini")
        return u
    return dep


def client_ip(r: Request) -> str | None:
    return r.client.host if r.client else None


def scoped(views: list[dict], u: User) -> list[dict]:
    """PPKA/Health Inspector: assigned cases (own name or own unit) and unassigned cases only."""
    if u.role != "ppka":
        return views
    return [c for c in views if c.get("assigned_officer") in (None, u.full_name) or (u.unit and c.get("assigned_unit") == u.unit)]


# ---------------- authentication ----------------
class LoginIn(BaseModel):
    username: str
    password: str
    otp: str | None = None


@router.post("/auth/login")
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    s = get_settings()
    u = db.scalars(select(User).where(User.username == body.username)).first()
    now = now_utc()
    if u and u.locked_until and to_dt(u.locked_until) > now:
        raise HTTPException(423, "Akaun dikunci sementara selepas cubaan gagal berulang. Cuba lagi kemudian.")
    if not u or not u.active or not verify_password(body.password, u.password_hash):
        if u:
            u.failed_attempts += 1
            if u.failed_attempts >= s.LOGIN_MAX_ATTEMPTS:
                u.locked_until, u.failed_attempts = now + timedelta(minutes=s.LOGIN_LOCK_MINUTES), 0
        audit(db, body.username[:64], "login_failed", "user", u.id if u else None, None, client_ip(request))
        db.commit()
        raise HTTPException(401, "Nama pengguna atau kata laluan tidak sah")
    if u.mfa_enabled and not verify_totp(u.mfa_secret, body.otp):
        audit(db, u.username, "login_mfa_failed", "user", u.id, None, client_ip(request))
        db.commit()
        raise HTTPException(401, "Kod MFA diperlukan atau tidak sah")
    u.failed_attempts, u.locked_until, u.last_login = 0, None, now
    set_session(response, u)
    response.set_cookie(CSRF_COOKIE, new_csrf(), httponly=False, secure=s.COOKIE_SECURE, samesite="strict", path="/")
    audit(db, u.username, "login", "user", u.id, None, client_ip(request))
    db.commit()
    return user_dict(u)


@router.post("/auth/logout")
def logout(response: Response, u: User = Depends(current_user), db: Session = Depends(get_db)):
    response.delete_cookie(SESSION_COOKIE, path="/")
    response.delete_cookie(CSRF_COOKIE, path="/")
    audit(db, u.username, "logout", "user", u.id)
    db.commit()
    return {"ok": True}


@router.get("/auth/me")
def me(u: User = Depends(current_user)):
    return user_dict(u)


# ---------------- synchronisation ----------------
@router.get("/sync/status")
def sync_status(u: User = Depends(current_user), db: Session = Depends(get_db)):
    return status(db)


@router.post("/sync/run")
def sync_run(u: User = Depends(need("trigger_sync")), db: Session = Depends(get_db)):
    run = run_sync(db, "manual", None, user=u.username)
    start = to_dt(run.started_at)
    created = [a for a in alerts_list(db) if a["status"] == "new" and to_dt(a["detected_at"]) >= start]
    return {"run": run_dict(run), "created": created}


@router.get("/sync/runs")
def sync_runs(u: User = Depends(current_user), db: Session = Depends(get_db)):
    return [run_dict(r) for r in db.scalars(select(SyncRun).order_by(SyncRun.started_at.desc()).limit(200))]


# ---------------- dashboard & cases ----------------
@router.get("/dashboard")
def dashboard(scope: str = "30d", u: User = Depends(current_user), db: Session = Depends(get_db)):
    views, rules = load_views(db)
    return build_dashboard(scoped(views, u), alerts_list(db), rules, now_ts(), today(), scope if scope in ("today", "7d", "30d") else "30d")


@router.get("/cases")
def list_cases(request: Request, page: int = 1, page_size: int = 25, u: User = Depends(need("view_cases")), db: Session = Depends(get_db)):
    f = {k: v for k, v in request.query_params.items() if k in FILTER_KEYS}
    views, _ = load_views(db)
    items = apply_filter(scoped(views, u), f, today())
    size = min(max(page_size, 1), 500)
    return {"items": items[(max(page, 1) - 1) * size: max(page, 1) * size], "total": len(items)}


def _view(db: Session, c: Case) -> dict:
    ls = last_success(db)
    return derive(case_to_dict(c), rules_map(db), now_ts(), get_settings().bbox, ls.id if ls else None)


def _get_case(db: Session, cid: str, u: User) -> Case:
    c = db.get(Case, cid)
    if not c or not scoped([{"assigned_officer": c.assigned_officer, "assigned_unit": c.assigned_unit}], u):
        raise HTTPException(404, "Kes tidak dijumpai")
    return c


@router.get("/cases/{cid}")
def get_case(cid: str, u: User = Depends(need("view_cases")), db: Session = Depends(get_db)):
    return _view(db, _get_case(db, cid, u))


class WorkflowIn(BaseModel):
    registration_status: str | None = None
    investigation_status: str | None = None
    action: str | None = None
    assigned_officer: str | None = None
    assigned_unit: str | None = None
    geocode_verified: bool | None = None
    note: str | None = None


@router.patch("/cases/{cid}/workflow")
def workflow(cid: str, body: WorkflowIn, request: Request, u: User = Depends(need("edit_workflow")), db: Session = Depends(get_db)):
    """Local EpiWatch workflow only. The original eNotifikasi record is never modified."""
    c = _get_case(db, cid, u)
    now = now_utc()
    notes, lf = list(c.notes or []), set(c.local_fields or [])
    n0 = len(notes)
    note_txt = (body.note or "")[:500] or None

    def note(action, frm, to):
        notes.append({"at": iso(now), "by": u.full_name, "role": u.role, "action": action, "from": frm, "to": to, "note": note_txt})

    if body.registration_status and body.registration_status != c.registration_status:
        if body.registration_status not in ("pending", "registered", "rejected", "duplicate", "referred"):
            raise HTTPException(400, "Status pendaftaran tidak sah")
        note("registration_status", c.registration_status, body.registration_status)
        c.registration_status = body.registration_status
        if body.registration_status == "registered" and not c.registered_at:
            c.registered_at = now
        lf.add("registration_status")
    if body.investigation_status and body.investigation_status != c.investigation_status:
        if body.investigation_status not in ("not_started", "in_progress", "completed"):
            raise HTTPException(400, "Status siasatan tidak sah")
        note("investigation_status", c.investigation_status, body.investigation_status)
        c.investigation_status = body.investigation_status
        if body.investigation_status != "not_started" and not c.first_action_at:
            c.first_action_at, c.action_documentation = now, "documented"
        if body.investigation_status == "completed":
            c.investigation_completed_at = now
        lf.add("investigation_status")
    if body.action == "document_action":
        note("document_action", c.action_documentation, "documented")
        c.first_action_at, c.action_documentation = c.first_action_at or now, "documented"
        lf.add("first_action_at")
    elif body.action == "confirm_no_action":
        note("confirm_no_action", c.action_documentation, "confirmed_none")
        c.action_documentation = "confirmed_none"
        lf.add("action_documentation")
    elif body.action in ("close", "reopen"):
        note(body.action, "open" if body.action == "close" else "closed", "closed" if body.action == "close" else "open")
        c.closed, c.closed_at = body.action == "close", now if body.action == "close" else None
        lf.add("closed")
    if "assigned_officer" in body.model_fields_set and body.assigned_officer != c.assigned_officer:
        note("assign", c.assigned_officer, body.assigned_officer)
        c.assigned_officer = body.assigned_officer
        if body.assigned_unit:
            c.assigned_unit = body.assigned_unit
        lf.add("assigned_officer")
    if body.geocode_verified is not None:
        note("geocode_verified", str(c.geocode_verified), str(body.geocode_verified))
        c.geocode_verified = body.geocode_verified
        lf.add("geocode_verified")
    if note_txt and len(notes) == n0:
        note("note", None, None)
    c.notes, c.local_fields = notes, sorted(lf)
    audit(db, u.username, "workflow_update", "case", c.id, body.model_dump_json(exclude_none=True), client_ip(request))
    db.commit()
    return _view(db, c)


@router.get("/export/cases.{fmt}")
def export_cases(fmt: str, request: Request, u: User = Depends(need("export_line_list")), db: Session = Depends(get_db)):
    f = {k: v for k, v in request.query_params.items() if k in FILTER_KEYS}
    views, _ = load_views(db)
    rows = apply_filter(scoped(views, u), f, today())
    title = f"EpiWatch PKD {get_settings().DISTRICT} — Senarai Kes — SULIT — dieksport oleh {u.username} pada {datetime.now(timezone.utc).isoformat(timespec='minutes')}"
    audit(db, u.username, "export", "cases", None, f"{fmt} {len(rows)} rekod {json.dumps(f)}", client_ip(request))
    db.commit()
    name = f"epiwatch-senarai-kes-{today()}.{fmt}"
    if fmt == "xlsx":
        return Response(exports.to_xlsx(rows, title), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", headers={"Content-Disposition": f"attachment; filename={name}"})
    if fmt == "csv":
        return Response(exports.to_csv(rows, title), media_type="text/csv", headers={"Content-Disposition": f"attachment; filename={name}"})
    raise HTTPException(400, "Format tidak disokong")


# ---------------- analysis ----------------
@router.post("/analytics")
def analytics(q: dict, u: User = Depends(need("view_analytics")), db: Session = Depends(get_db)):
    views, rules = load_views(db)
    return build_analytics(scoped(views, u), q, today(), rules, population(db), now_ts())


@router.post("/analytics/facilities")
def facilities(q: dict, u: User = Depends(need("view_analytics")), db: Session = Depends(get_db)):
    views, _ = load_views(db)
    return facility_performance(scoped(views, u), q, today(), now_ts())


@router.get("/data-quality")
def dq(u: User = Depends(current_user), db: Session = Depends(get_db)):
    views, _ = load_views(db)
    res = data_quality(apply_filter(scoped(views, u), {"period": "30d"}, today()))
    if not can(u.role, "view_cases"):
        res["flagged"] = []
    return res


@router.get("/gis/cases")
def gis(request: Request, period: str = "30d", disease: str | None = None, u: User = Depends(need("view_analytics")), db: Session = Depends(get_db)):
    s = get_settings()
    views, _ = load_views(db)
    q = request.query_params
    cs = [c for c in apply_filter(scoped(views, u), {"period": period, "from": q.get("from"), "to": q.get("to"), "disease": disease}, today())
          if c["registration_status"] != "duplicate" and not c.get("probable_duplicate_of")]
    pts, nv, ex = [], [], {"no_coords": 0, "outside_district": 0, "invalid": 0, "approximate": 0}
    for c in cs:
        if "pending_geocode" in c["dq_flags"]:
            ex["no_coords"] += 1
            continue
        if "invalid_coordinates" in c["dq_flags"]:
            ex["invalid"] += 1
            continue
        p = {"id": c["id"], "case_ref": c["case_ref"], "disease": c["disease"], "disease_name": c["disease_name"], "date": kl_date(c["notified_at"]) if c.get("notified_at") else None,
             "mukim": c.get("mukim"), "locality": c.get("locality"), "lat": c["lat"], "lng": c["lng"], "coord_source": c.get("coord_source"), "confidence": c.get("geocode_confidence"),
             "verified": c.get("geocode_verified"), "approximate": c.get("coord_source") == "locality_centroid", "category": c["category"]}
        if "outside_district" in c["dq_flags"]:
            ex["outside_district"] += 1
            nv.append(p)
            continue
        ex["approximate"] += p["approximate"]
        if "low_confidence_geocode" in c["dq_flags"]:
            nv.append(p)
        pts.append(p)
    agg: dict[str, list] = {}
    for p in pts:
        if p["mukim"]:
            agg.setdefault(p["mukim"], []).append(p)
    aggregates = [{"mukim": m, "lat": sum(x["lat"] for x in v) / len(v), "lng": sum(x["lng"] for x in v) / len(v), "count": len(v)} for m, v in agg.items()]
    allowed = can(u.role, "view_gis_points")
    b = s.bbox
    return {"mode": "points" if allowed else "aggregate", "points": pts if allowed else [], "aggregates": aggregates, "excluded": ex, "needs_verification": nv if allowed else [],
            "alerts": [a for a in alerts_list(db) if a.get("center") and a["status"] in ACTIVE and (not disease or a["disease"] == disease)],
            "district": {"name": s.DISTRICT, "center": [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], "bbox": list(b)}}


# ---------------- alerts ----------------
@router.get("/alerts")
def alerts(u: User = Depends(need("view_ews")), db: Session = Depends(get_db)):
    return sort_alerts(alerts_list(db))


class TransitionIn(BaseModel):
    to: str | None = None
    note: str | None = None
    assigned_officer: str | None = None


PERM = {"acknowledged": "ack_alert", "under_verification": "verify_alert", "dismissed": "verify_alert", "confirmed": "confirm_outbreak", "resolved": "resolve_alert"}


@router.post("/alerts/{aid}/transition")
def transition(aid: str, body: TransitionIn, request: Request, u: User = Depends(current_user), db: Session = Depends(get_db)):
    row = db.get(Alert, aid)
    if not row:
        raise HTTPException(404, "Amaran tidak dijumpai")
    a = json.loads(json.dumps(row.data))
    now = iso(now_ts())
    if body.to:
        if not can(u.role, PERM.get(body.to, "confirm_outbreak")):
            raise HTTPException(403, "Peranan anda tidak dibenarkan untuk peralihan ini (pengesahan wabak hanya oleh pegawai berkuasa)")
        if body.to not in TRANSITIONS[a["status"]]:
            raise HTTPException(400, f"Peralihan {a['status']} → {body.to} tidak dibenarkan")
        a["events"].append({"at": now, "by": u.full_name, "from": a["status"], "to": body.to, "note": body.note})
        a["status"] = body.to
        if body.to == "confirmed":
            yr = today()[:4]
            n = sum(1 for x in alerts_list(db) if (x.get("outbreak_id") or "").startswith(f"WBK-SGT-{yr}")) + 1
            a["outbreak_id"] = f"WBK-SGT-{yr}-{n:03d}"
            for c in db.scalars(select(Case).where(Case.id.in_(a["case_ids"]))):
                c.outbreak_id = a["outbreak_id"]
                c.local_fields = sorted(set(c.local_fields or []) | {"outbreak_id"})
    elif not can(u.role, "ack_alert"):
        raise HTTPException(403, "Akses ditolak")
    elif body.note:
        a["events"].append({"at": now, "by": u.full_name, "from": a["status"], "to": a["status"], "note": body.note})
    if "assigned_officer" in body.model_fields_set:
        if not can(u.role, "ack_alert"):
            raise HTTPException(403, "Akses ditolak")
        a["assigned_officer"] = body.assigned_officer
    a["new_cases_since_review"], a["updated_at"] = 0, now
    save_alerts(db, [a])
    audit(db, u.username, "alert_transition", "alert", aid, body.model_dump_json(exclude_none=True), client_ip(request))
    db.commit()
    return a


@router.post("/alerts/evaluate")
def rerun_ews(u: User = Depends(need("ack_alert")), db: Session = Depends(get_db)):
    created = evaluate_alerts(db)
    audit(db, u.username, "ews_run", "alerts", None, f"{len(created)} amaran baharu")
    db.commit()
    return {"created": created}


# ---------------- rules ----------------
ORDER = {"critical": 0, "high": 1, "medium": 2, "low": 3}


@router.get("/rules")
def list_rules(u: User = Depends(current_user), db: Session = Depends(get_db)):
    return sorted(rules_map(db).values(), key=lambda r: (ORDER.get(r["priority"], 9), r["code"]))


@router.put("/rules/{code}")
def save_rule(code: str, body: dict, u: User = Depends(need("edit_rules")), db: Session = Depends(get_db)):
    row = db.get(DiseaseRule, code)
    data = dict(body, code=code, updated_at=iso(now_ts()))
    if row and not can(u.role, "approve_rules"):  # only the epidemiologist approves/activates
        for k in ("status", "verification", "approved_by", "approved_at"):
            data[k] = row.data.get(k)
    if not row:
        data.update(status="draft", verification="pending_verification")
        row = DiseaseRule(code=code, data=data, status="draft")
        db.add(row)
    row.data, row.status = data, data["status"]
    audit(db, u.username, "rule_update", "rule", code)
    db.commit()
    return data


class ApproveIn(BaseModel):
    activate: bool = True


@router.post("/rules/{code}/approve")
def approve_rule(code: str, body: ApproveIn, u: User = Depends(need("approve_rules")), db: Session = Depends(get_db)):
    row = db.get(DiseaseRule, code)
    if not row:
        raise HTTPException(404, "Peraturan tidak dijumpai")
    data = dict(row.data, verification="verified", status="active" if body.activate else "draft", approved_by=u.full_name, approved_at=iso(now_ts()))
    row.data, row.status = data, data["status"]
    audit(db, u.username, "rule_approve", "rule", code, data["status"])
    db.commit()
    return data


# ---------------- reports ----------------
@router.get("/reports/daily")
def daily_report(date: str | None = None, at: int | None = None, u: User = Depends(need("view_reports")), db: Session = Depends(get_db)):
    d = date or today()
    if d == today() and not at:
        data = generate_daily_report(db, None)
        db.rollback()  # live view; scheduled runs store the archived copy
        return data
    q = select(Report).where(Report.type == "daily", Report.date == d)
    if at:
        q = q.where(Report.generated_at <= datetime.fromtimestamp(at / 1000 + 120, timezone.utc))
    row = db.scalars(q.order_by(Report.generated_at.desc())).first()
    if not row:
        raise HTTPException(404, "Tiada laporan tersimpan untuk tarikh ini")
    return row.data


@router.get("/reports/daily.pdf")
def daily_pdf(date: str | None = None, u: User = Depends(need("view_reports")), db: Session = Depends(get_db)):
    data = daily_report(date, None, u, db)
    return Response(exports.report_pdf(data["text"]), media_type="application/pdf", headers={"Content-Disposition": f"attachment; filename=laporan-harian-{data['date']}.pdf"})


@router.get("/reports/weekly")
def weekly_report(year: int, week: int, u: User = Depends(need("view_reports")), db: Session = Depends(get_db)):
    views, rules = load_views(db)
    return reports.build_weekly(scoped(views, u), alerts_list(db), rules, year, week, now_ts(), get_settings().DATA_SOURCE_MODE == "D")


@router.get("/reports/archive")
def archive(u: User = Depends(need("view_reports")), db: Session = Depends(get_db)):
    return [{"id": r.id, "type": r.type, "date": r.date, "epiweek": r.epiweek, "slot": r.slot, "provisional": r.provisional, "generated_at": iso(r.generated_at), "title": r.title}
            for r in db.scalars(select(Report).order_by(Report.generated_at.desc()).limit(300))]


# ---------------- manual import (Mode C) ----------------
@router.post("/import/preview")
async def import_preview(file: UploadFile = File(...), mapping: str | None = Form(None), u: User = Depends(need("import_data")), db: Session = Depends(get_db)):
    data = await file.read()
    if len(data) > 20 * 1024 * 1024:
        raise HTTPException(413, "Fail melebihi 20 MB")
    cols, rows = read_table(file.filename or "upload.csv", data)
    mp = json.loads(mapping) if mapping else auto_map(cols)
    prev = build_preview(file.filename or "upload", cols, rows, mp, set(db.scalars(select(Case.notification_id))), get_settings().DISTRICT)
    batch = ImportBatch(user=u.username, data={"records": prev["records"], "file": file.filename})
    db.add(batch)
    db.flush()
    audit(db, u.username, "import_preview", "import", batch.token, f"{file.filename}: {prev['valid']}/{prev['total']}")
    db.commit()
    return {**prev, "records": [], "token": batch.token}


class CommitIn(BaseModel):
    token: str


@router.post("/import/commit")
def import_commit(body: CommitIn, u: User = Depends(need("import_data")), db: Session = Depends(get_db)):
    batch = db.get(ImportBatch, body.token)
    if not batch or batch.user != u.username:
        raise HTTPException(404, "Kelompok import tidak dijumpai atau tamat")
    n, upd, d = upsert_records(db, batch.data["records"], None)
    fname = batch.data.get("file")
    db.delete(batch)
    db.flush()
    evaluate_alerts(db)
    audit(db, u.username, "import_commit", "import", body.token, f"{fname}: baharu {n}, dikemas kini {upd}, berganda {d}")
    db.commit()
    return {"inserted": n, "updated": upd, "duplicates": d}


# ---------------- users & audit ----------------
class UserIn(BaseModel):
    id: str | None = None
    username: str | None = None
    full_name: str | None = None
    role: str | None = None
    unit: str | None = None
    active: bool | None = None
    mfa_enabled: bool | None = None
    password: str | None = None


def _apply_user(row: User, body: UserIn) -> dict:
    extra = {}
    if body.role is not None:
        if body.role not in ROLES:
            raise HTTPException(400, "Peranan tidak sah")
        row.role = body.role
    for k in ("full_name", "unit", "active"):
        if getattr(body, k) is not None:
            setattr(row, k, getattr(body, k))
    if body.password:
        if not password_policy_ok(body.password):
            raise HTTPException(400, "Kata laluan mesti sekurang-kurangnya 12 aksara dengan huruf dan nombor")
        row.password_hash = hash_password(body.password)
    if body.mfa_enabled is not None:
        if body.mfa_enabled and not row.mfa_secret:
            row.mfa_secret = pyotp.random_base32()
            extra["mfa_provisioning_uri"] = pyotp.TOTP(row.mfa_secret).provisioning_uri(name=row.username, issuer_name="EpiWatch PKD")
        row.mfa_enabled = body.mfa_enabled
    return extra


@router.get("/users")
def users(u: User = Depends(need("manage_users")), db: Session = Depends(get_db)):
    return [user_dict(x) for x in db.scalars(select(User).order_by(User.username))]


@router.post("/users")
def create_user(body: UserIn, u: User = Depends(need("manage_users")), db: Session = Depends(get_db)):
    if not body.username or not body.full_name or not body.password:
        raise HTTPException(400, "Nama pengguna, nama penuh dan kata laluan sementara diperlukan")
    if db.scalars(select(User).where(User.username == body.username)).first():
        raise HTTPException(409, "Nama pengguna telah wujud")
    row = User(username=body.username, full_name=body.full_name, role="ppka", password_hash="")
    extra = _apply_user(row, body)
    db.add(row)
    db.flush()
    audit(db, u.username, "user_create", "user", row.id, f"{row.username} ({row.role})")
    db.commit()
    return {**user_dict(row), **extra}


@router.put("/users/{uid}")
def update_user(uid: str, body: UserIn, u: User = Depends(need("manage_users")), db: Session = Depends(get_db)):
    row = db.get(User, uid)
    if not row:
        raise HTTPException(404, "Pengguna tidak dijumpai")
    extra = _apply_user(row, body)
    audit(db, u.username, "user_update", "user", uid, f"{row.username} ({row.role}{'' if row.active else ', nyahaktif'})")
    db.commit()
    return {**user_dict(row), **extra}


@router.get("/audit")
def audit_log(u: User = Depends(need("view_audit")), db: Session = Depends(get_db)):
    return [{"at": iso(a.at), "user": a.user, "action": a.action, "entity": a.entity, "entity_id": a.entity_id, "detail": a.detail}
            for a in db.scalars(select(AuditLog).order_by(AuditLog.at.desc()).limit(500))]


@router.get("/lookups/officers")
def officers(u: User = Depends(current_user), db: Session = Depends(get_db)):
    names = {x for x in db.scalars(select(Case.assigned_officer).distinct()) if x}
    names |= {x.full_name for x in db.scalars(select(User).where(User.role.in_(["ppka", "cdc_mo"]), User.active.is_(True)))}
    return sorted(names)


@router.get("/lookups")
def lookups(u: User = Depends(current_user), db: Session = Depends(get_db)):
    return {"mukims": sorted(x for x in db.scalars(select(Case.mukim).distinct()) if x), "facilities": sorted(x for x in db.scalars(select(Case.facility).distinct()) if x)}


@router.get("/health")
def health(db: Session = Depends(get_db)):
    return {"status": "ok", "cases": db.scalar(select(func.count()).select_from(Case)), "time": iso(now_ts())}
