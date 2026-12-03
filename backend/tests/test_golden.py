"""The offline demo's snapshot and golden transcript must match what the backend produces now."""
import json
from pathlib import Path

from app.tools.export import build, dump

DEMO = Path(__file__).resolve().parents[2] / 'app' / 'src' / 'demo'


def test_committed_demo_fixtures_are_current():
    snapshot, transcript = build()
    assert (DEMO / 'snapshot.json').read_text(encoding='utf-8') == dump(snapshot), \
        'snapshot.json is stale: run `python -m app.tools.export ../app/src/demo`'
    assert (DEMO / 'golden.json').read_text(encoding='utf-8') == dump(transcript), \
        'golden.json is stale: run `python -m app.tools.export ../app/src/demo`'


def test_golden_covers_reads_writes_and_errors():
    calls = json.loads((DEMO / 'golden.json').read_text(encoding='utf-8'))
    assert {c['method'] for c in calls} == {'GET', 'POST', 'PATCH', 'DELETE'}
    assert {c['status'] for c in calls} >= {200, 201, 204, 404, 409}
