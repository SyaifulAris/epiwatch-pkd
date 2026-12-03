import os
import tempfile

_DB = os.path.join(tempfile.mkdtemp(), "test.db")
os.environ.update(DATABASE_URL=f"sqlite:///{_DB}", SCHEDULER_ENABLED="false", COOKIE_SECURE="false", DATA_SOURCE_MODE="D",
                  DEMO_PASSWORD="Demo-test-2026", SECRET_KEY="unit-test-secret-key-0123456789abcdef")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.seed import seed_demo  # noqa: E402

PW = "Demo-test-2026"


@pytest.fixture(scope="session", autouse=True)
def seeded():
    seed_demo(90)


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def login(c, username: str) -> dict:
    r = c.post("/api/auth/login", json={"username": username, "password": PW})
    assert r.status_code == 200, r.text
    return {"X-CSRF-Token": c.cookies.get("epiwatch_csrf")}
