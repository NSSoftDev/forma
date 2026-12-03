import os

os.environ['DATABASE_URL'] = os.getenv('TEST_DATABASE_URL', 'sqlite://')   # CI also runs against PostgreSQL
os.environ['SEED_DEMO'] = '0'

import pytest
from fastapi.testclient import TestClient

from app.clock import FixedClock, get_clock
from app.db import Base, SessionLocal, engine
from app.main import app
from app.seed import DEMO_EMAIL, DEMO_PASSWORD, seed_demo_user
from app.tools.export import ANCHOR, NOW


@pytest.fixture()
def client():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        seed_demo_user(db, ANCHOR)
    app.dependency_overrides[get_clock] = lambda: FixedClock(NOW)
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture()
def auth(client):
    r = client.post('/api/v1/auth/login', json={'email': DEMO_EMAIL, 'password': DEMO_PASSWORD})
    return {'Authorization': f"Bearer {r.json()['token']}"}


@pytest.fixture()
def newcomer(client):
    r = client.post('/api/v1/auth/register', json={'email': 'new@example.com', 'name': 'Дина', 'password': 'long-password'})
    assert r.status_code == 201
    return {'Authorization': f"Bearer {r.json()['token']}"}
