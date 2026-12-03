import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import select

from app import __version__
from app.api import router
from app.config import get_settings
from app.db import Base, SessionLocal, engine
from app.models import DiseaseRule
from app.rule_templates import demo_rules, production_rules
from app.security import CSRF_COOKIE

logging.basicConfig(level=logging.INFO)


def ensure_rules() -> None:
    with SessionLocal() as db:
        if db.scalars(select(DiseaseRule)).first() is None:
            rules = demo_rules() if get_settings().DATA_SOURCE_MODE == "D" else production_rules()
            for r in rules:
                db.add(DiseaseRule(code=r["code"], status=r["status"], data=r))
            db.commit()


@asynccontextmanager
async def lifespan(app: FastAPI):
    s = get_settings()
    if s.AUTO_CREATE_TABLES:
        Base.metadata.create_all(engine)
    ensure_rules()
    if s.SCHEDULER_ENABLED:
        from app.services import scheduler
        scheduler.start()
    yield
    if s.SCHEDULER_ENABLED:
        from app.services import scheduler
        scheduler.shutdown()


settings = get_settings()
app = FastAPI(title="EpiWatch PKD API", version=__version__, lifespan=lifespan,
              docs_url=None if settings.is_production else "/api/docs", openapi_url=None if settings.is_production else "/api/openapi.json")
if settings.CORS_ORIGINS:
    app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in settings.CORS_ORIGINS.split(",")], allow_credentials=True,
                       allow_methods=["GET", "POST", "PUT", "PATCH"], allow_headers=["Content-Type", "X-CSRF-Token"])

UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}
CSRF_EXEMPT = {"/api/auth/login"}


@app.middleware("http")
async def security(request: Request, call_next):
    # Double-submit CSRF protection for state-changing requests
    if request.method in UNSAFE and request.url.path.startswith("/api/") and request.url.path not in CSRF_EXEMPT:
        cookie, header = request.cookies.get(CSRF_COOKIE), request.headers.get("X-CSRF-Token")
        if not cookie or not header or cookie != header:
            return JSONResponse({"detail": "Token CSRF tidak sah"}, status_code=403)
    resp = await call_next(request)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Referrer-Policy"] = "no-referrer"
    resp.headers["Permissions-Policy"] = "geolocation=(), camera=(), microphone=()"
    if request.url.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"  # confidential responses are never cached
    if settings.is_production:
        resp.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return resp


app.include_router(router)
