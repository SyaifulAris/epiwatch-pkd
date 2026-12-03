"""Versioned, idempotent schema migrations. Run with: python -m app.migrate
Versions applied are recorded in table schema_migrations."""
from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, MetaData, String, Table, select, text

from app import models  # noqa: F401  (register tables)
from app.db import Base, engine

VERSIONS = MetaData()
schema_migrations = Table("schema_migrations", VERSIONS, Column("version", String(64), primary_key=True), Column("applied_at", DateTime(timezone=True)))

# PostGIS: point geometry generated from lat/lng (WGS84 / EPSG:4326) with a GiST spatial index
POSTGIS_STEPS = [
    "create extension if not exists postgis",
    "alter table cases add column if not exists geom geometry(Point, 4326) generated always as "
    "(case when lat is not null and lng is not null then ST_SetSRID(ST_MakePoint(lng, lat), 4326) end) stored",
    "create index if not exists ix_cases_geom on cases using gist (geom)",
]


def _initial(conn) -> None:
    Base.metadata.create_all(conn)


def _postgis(conn) -> None:
    if conn.dialect.name == "postgresql":
        for step in POSTGIS_STEPS:
            conn.execute(text(step))


MIGRATIONS = [("0001_initial", _initial), ("0002_postgis_geometry", _postgis)]


def migrate() -> list[str]:
    applied = []
    with engine.begin() as conn:
        schema_migrations.create(conn, checkfirst=True)
        done = set(conn.scalars(select(schema_migrations.c.version)))
        for version, step in MIGRATIONS:
            if version not in done:
                step(conn)
                conn.execute(schema_migrations.insert().values(version=version, applied_at=datetime.now(timezone.utc)))
                applied.append(version)
    return applied


if __name__ == "__main__":
    print("Applied:", migrate() or "none (up to date)")
