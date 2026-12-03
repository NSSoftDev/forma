"""
Export the offline-demo snapshot and the golden API transcript.

    python -m app.tools.export ../app/src/demo

writes
  snapshot.json — the demo user's dataset on ANCHOR (what the app's demo engine serves)
  golden.json   — a scripted sequence of real API calls (reads, a full workout, logging,
                  errors) with the responses FastAPI returned at a fixed clock

The app's test suite (app/src/demo/engine.test.ts) replays golden.json against the
TypeScript engine and requires identical responses; tests/test_golden.py checks the
committed files are up to date with the backend.
"""
from __future__ import annotations

import json
import os
import sys
from datetime import date, datetime
from pathlib import Path

ANCHOR = date(2026, 11, 12)                     # a Thursday: the "Upper body" day of program week 3
NOW = datetime(2026, 11, 12, 18, 40, 0)


def build() -> tuple[dict, list[dict]]:
    os.environ['DATABASE_URL'] = 'sqlite://'
    os.environ['SEED_DEMO'] = '0'
    from fastapi.testclient import TestClient

    from ..clock import FixedClock, get_clock
    from ..db import Base, SessionLocal, engine
    from ..main import app
    from ..seed import DEMO_EMAIL, DEMO_PASSWORD, seed_demo_user
    from ..services import dataset

    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        user = seed_demo_user(db, ANCHOR)
        snapshot = dataset.load(db, user)
    snapshot = {'anchor': ANCHOR.isoformat(), 'now': NOW.isoformat(), **snapshot}

    app.dependency_overrides[get_clock] = lambda: FixedClock(NOW)
    transcript: list[dict] = []
    with TestClient(app) as client:
        token = client.post('/api/v1/auth/login', json={'email': DEMO_EMAIL, 'password': DEMO_PASSWORD}).json()['token']
        h = {'Authorization': f'Bearer {token}'}

        def call(method: str, path: str, body: dict | None = None) -> object:
            r = client.request(method, path, json=body, headers=h)
            out = None if r.status_code == 204 else r.json()
            transcript.append({'method': method, 'path': path, 'body': body, 'status': r.status_code, 'response': out})
            return out

        for path in ['/api/v1/me', '/api/v1/today', '/api/v1/week', '/api/v1/plan/week', '/api/v1/programs',
                     '/api/v1/programs/strength-tone', '/api/v1/programs/hiit-home', '/api/v1/exercises?q=%D0%B6%D0%B8%D0%BC',
                     '/api/v1/exercises?muscle=legs', '/api/v1/progress?range=week', '/api/v1/progress?range=month',
                     '/api/v1/progress?range=year', '/api/v1/coach', '/api/v1/nutrition/today',
                     '/api/v1/sessions?limit=5', '/api/v1/sessions?limit=3&offset=2', '/api/v1/sessions/active']:
            call('GET', path)

        # a full workout from today's plan, the way the app drives it
        s = call('POST', '/api/v1/sessions', {'day_id': snapshot['programs'][0]['days'][2]['id']})
        call('POST', '/api/v1/sessions', {'day_id': None})                       # 409: one workout at a time
        call('GET', '/api/v1/sessions/active')
        bench = s['exercises'][0]
        for i, st in enumerate(bench['sets']):
            body = {'weight': 85, 'reps': 8, 'done': True} if i < 3 else {'reps': 7, 'done': True}
            call('PATCH', f"/api/v1/sessions/{s['id']}/sets/{st['id']}", body)
        call('POST', f"/api/v1/sessions/{s['id']}/sets", {'exercise_id': bench['exercise_id']})
        for ex in s['exercises'][1:3]:
            for st in ex['sets']:
                call('PATCH', f"/api/v1/sessions/{s['id']}/sets/{st['id']}", {'done': True})
        call('PATCH', f"/api/v1/sessions/{s['id']}/sets/999999", {'done': True})  # 404
        call('POST', f"/api/v1/sessions/{s['id']}/finish", {'duration_s': 2712, 'avg_hr': 138, 'max_hr': 171})
        call('POST', f"/api/v1/sessions/{s['id']}/finish", {})                      # 409: already finished
        for path in ['/api/v1/today', '/api/v1/week', '/api/v1/plan/week', '/api/v1/progress?range=month',
                     '/api/v1/coach', f"/api/v1/sessions/{s['id']}"]:
            call('GET', path)

        # a free workout that gets discarded
        free = call('POST', '/api/v1/sessions', {})
        call('POST', f"/api/v1/sessions/{free['id']}/sets", {'exercise_id': 2})
        call('DELETE', f"/api/v1/sessions/{free['id']}")
        call('GET', '/api/v1/sessions/active')

        # daily logging
        call('POST', '/api/v1/activity/water', {'ml': 250})
        call('POST', '/api/v1/body/weight', {'weight': 78.2})
        call('POST', '/api/v1/nutrition/today', {'protein_g': 32, 'carbs_g': 45, 'fat_g': 12})
        call('PATCH', '/api/v1/me', {'goals': {'workouts_month': 18, 'water_ml': 3000}})
        call('GET', '/api/v1/today')
        call('GET', '/api/v1/programs/unknown')                                  # 404
        call('POST', '/api/v1/programs/couch-to-10k/enroll')
        call('GET', '/api/v1/programs')
        call('GET', '/api/v1/coach')
    app.dependency_overrides.clear()
    return snapshot, transcript


def dump(obj: object) -> str:
    return json.dumps(obj, ensure_ascii=False, indent=1, sort_keys=True) + '\n'


def main(out_dir: str) -> None:
    snapshot, transcript = build()
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    (out / 'snapshot.json').write_text(dump(snapshot), encoding='utf-8')
    (out / 'golden.json').write_text(dump(transcript), encoding='utf-8')
    print(f'snapshot: {len(snapshot["sessions"])} sessions; golden: {len(transcript)} calls -> {out}')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '../app/src/demo')
