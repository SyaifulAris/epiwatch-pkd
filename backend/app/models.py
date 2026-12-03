"""Database schema. Case fields mirror frontend/src/lib/types.ts (CaseRecord).
Source fields (from eNotifikasi / import) and local EpiWatch workflow fields are kept distinct:
local overrides are listed in `local_fields` and every local change is appended to `notes` + AuditLog.
Direct identifiers (name, IC, phone, address) are NOT stored.
"""
import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, Float, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base

J = JSON().with_variant(JSONB(), "postgresql")
TS = DateTime(timezone=True)


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return uuid.uuid4().hex


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    username: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(16))
    unit: Mapped[str | None] = mapped_column(String(100), nullable=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    mfa_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    mfa_secret: Mapped[str | None] = mapped_column(String(64), nullable=True)
    failed_attempts: Mapped[int] = mapped_column(Integer, default=0)
    locked_until: Mapped[datetime | None] = mapped_column(TS, nullable=True)
    last_login: Mapped[datetime | None] = mapped_column(TS, nullable=True)
    created_at: Mapped[datetime] = mapped_column(TS, default=now_utc)


class Case(Base):
    __tablename__ = "cases"
    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=new_id)
    notification_id: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    case_ref: Mapped[str] = mapped_column(String(32), index=True)
    registration_no: Mapped[str | None] = mapped_column(String(64), nullable=True)
    disease: Mapped[str] = mapped_column(String(32), index=True)
    case_classification: Mapped[str] = mapped_column(String(16), default="unknown")
    age: Mapped[float | None] = mapped_column(Float, nullable=True)
    sex: Mapped[str] = mapped_column(String(1), default="U")
    nationality: Mapped[str | None] = mapped_column(String(64), nullable=True)
    onset_date: Mapped[str | None] = mapped_column(String(10), nullable=True)
    diagnosis_date: Mapped[str | None] = mapped_column(String(10), nullable=True)
    notified_at: Mapped[datetime | None] = mapped_column(TS, nullable=True, index=True)
    received_at: Mapped[datetime | None] = mapped_column(TS, nullable=True, index=True)
    facility: Mapped[str | None] = mapped_column(String(200), nullable=True)
    facility_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    lab_confirmed: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    admitted: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    outcome: Mapped[str | None] = mapped_column(String(64), nullable=True)
    registration_status: Mapped[str] = mapped_column(String(16), default="unknown")
    registered_at: Mapped[datetime | None] = mapped_column(TS, nullable=True)
    investigation_status: Mapped[str] = mapped_column(String(16), default="unknown")
    first_action_at: Mapped[datetime | None] = mapped_column(TS, nullable=True)
    action_documentation: Mapped[str] = mapped_column(String(16), default="no_documented")
    assigned_officer: Mapped[str | None] = mapped_column(String(200), nullable=True)
    assigned_unit: Mapped[str | None] = mapped_column(String(100), nullable=True)
    investigation_completed_at: Mapped[datetime | None] = mapped_column(TS, nullable=True)
    closed: Mapped[bool] = mapped_column(Boolean, default=False)
    closed_at: Mapped[datetime | None] = mapped_column(TS, nullable=True)
    outbreak_id: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    district: Mapped[str] = mapped_column(String(64))
    mukim: Mapped[str | None] = mapped_column(String(100), nullable=True, index=True)
    locality: Mapped[str | None] = mapped_column(String(200), nullable=True)
    premise_category: Mapped[str | None] = mapped_column(String(64), nullable=True)
    institution: Mapped[str | None] = mapped_column(String(200), nullable=True)
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)  # WGS84 / EPSG:4326
    lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    coord_source: Mapped[str | None] = mapped_column(String(32), nullable=True)
    geocode_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    geocode_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    source: Mapped[str] = mapped_column(String(16), default="enotifikasi")
    source_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    first_seen_at: Mapped[datetime] = mapped_column(TS, default=now_utc)
    first_seen_sync_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    last_updated_at: Mapped[datetime] = mapped_column(TS, default=now_utc)
    probable_duplicate_of: Mapped[str | None] = mapped_column(String(64), nullable=True)
    local_fields: Mapped[list] = mapped_column(J, default=list)
    notes: Mapped[list] = mapped_column(J, default=list)


class CaseVersion(Base):
    """Tracks changes to the original source record across synchronisation cycles."""
    __tablename__ = "case_versions"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    case_id: Mapped[str] = mapped_column(String(64), index=True)
    sync_run_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    changed: Mapped[dict] = mapped_column(J, default=dict)
    created_at: Mapped[datetime] = mapped_column(TS, default=now_utc)


class DiseaseRule(Base):
    __tablename__ = "disease_rules"
    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    status: Mapped[str] = mapped_column(String(16), default="draft")
    data: Mapped[dict] = mapped_column(J)


class Alert(Base):
    __tablename__ = "alerts"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    status: Mapped[str] = mapped_column(String(24), index=True)
    disease: Mapped[str] = mapped_column(String(32))
    updated_at: Mapped[datetime] = mapped_column(TS, default=now_utc)
    data: Mapped[dict] = mapped_column(J)


class SyncRun(Base):
    __tablename__ = "sync_runs"
    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=new_id)
    trigger: Mapped[str] = mapped_column(String(16))
    slot: Mapped[str | None] = mapped_column(String(8), nullable=True)
    mode: Mapped[str] = mapped_column(String(1))
    attempt: Mapped[int] = mapped_column(Integer, default=0)
    started_at: Mapped[datetime] = mapped_column(TS, default=now_utc, index=True)
    finished_at: Mapped[datetime | None] = mapped_column(TS, nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="running", index=True)
    new_records: Mapped[int] = mapped_column(Integer, default=0)
    updated_records: Mapped[int] = mapped_column(Integer, default=0)
    duplicates: Mapped[int] = mapped_column(Integer, default=0)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    alerts_created: Mapped[int] = mapped_column(Integer, default=0)


class Report(Base):
    __tablename__ = "reports"
    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=new_id)
    type: Mapped[str] = mapped_column(String(16))
    date: Mapped[str] = mapped_column(String(10), index=True)
    epiweek: Mapped[str] = mapped_column(String(16))
    slot: Mapped[str | None] = mapped_column(String(8), nullable=True)
    provisional: Mapped[bool] = mapped_column(Boolean, default=False)
    generated_at: Mapped[datetime] = mapped_column(TS, default=now_utc)
    title: Mapped[str] = mapped_column(String(200))
    data: Mapped[dict] = mapped_column(J)
    sync_run_id: Mapped[str | None] = mapped_column(String(64), nullable=True)


class AuditLog(Base):
    __tablename__ = "audit_log"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    at: Mapped[datetime] = mapped_column(TS, default=now_utc, index=True)
    user: Mapped[str] = mapped_column(String(64))
    action: Mapped[str] = mapped_column(String(64))
    entity: Mapped[str] = mapped_column(String(32))
    entity_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    detail: Mapped[str | None] = mapped_column(Text, nullable=True)
    ip: Mapped[str | None] = mapped_column(String(64), nullable=True)


class Population(Base):
    """Official population denominators (e.g. DOSM) for incidence rates. Empty by default."""
    __tablename__ = "population"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    mukim: Mapped[str] = mapped_column(String(100))
    year: Mapped[int] = mapped_column(Integer)
    population: Mapped[int] = mapped_column(Integer)
    source: Mapped[str] = mapped_column(String(200))


class ImportBatch(Base):
    __tablename__ = "import_batches"
    token: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    user: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(TS, default=now_utc)
    data: Mapped[dict] = mapped_column(J)


class SourceState(Base):
    """Integration safety state (e.g. authentication failure lock to prevent account lockout)."""
    __tablename__ = "source_state"
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[dict] = mapped_column(J, default=dict)
