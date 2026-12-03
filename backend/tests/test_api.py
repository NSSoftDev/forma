API = '/api/v1'


def test_health_and_auth_required(client):
    assert client.get('/health').json() == {'status': 'ok'}
    r = client.get(f'{API}/today')
    assert r.status_code == 401 and r.headers['www-authenticate'] == 'Bearer'
    assert client.get(f'{API}/today', headers={'Authorization': 'Bearer nope'}).status_code == 401


def test_register_login_and_duplicates(client, newcomer):
    me = client.get(f'{API}/me', headers=newcomer).json()
    assert me['name'] == 'Дина' and me['goals']['workouts_month'] == 16
    dup = client.post(f'{API}/auth/register', json={'email': 'NEW@example.com', 'name': 'X', 'password': 'long-password'})
    assert dup.status_code == 409
    assert client.post(f'{API}/auth/login', json={'email': 'new@example.com', 'password': 'wrong-one'}).status_code == 401
    assert client.post(f'{API}/auth/register', json={'email': 'a@b.co', 'name': 'X', 'password': 'short'}).status_code == 422


def test_new_user_has_empty_but_valid_dashboard(client, newcomer):
    t = client.get(f'{API}/today', headers=newcomer).json()
    assert t['plan'] is None and t['streak'] == {'days': 0, 'best': 0} and t['rings']['move']['value'] == 0
    assert client.get(f'{API}/plan/week', headers=newcomer).json() is None
    p = client.get(f'{API}/progress?range=year', headers=newcomer).json()
    assert p['volume']['total'] == 0 and p['records'] == [] and p['weight']['current'] is None


def test_profile_goals_and_timezone(client, auth):
    r = client.patch(f'{API}/me', headers=auth, json={'goals': {'steps': 12000}, 'tz': 'Europe/Berlin'})
    assert r.json()['goals']['steps'] == 12000 and r.json()['tz'] == 'Europe/Berlin'
    assert client.patch(f'{API}/me', headers=auth, json={'tz': 'Mars/Olympus'}).status_code == 422
    assert client.patch(f'{API}/me', headers=auth, json={'goals': {'steps': 5}}).status_code == 422
    assert client.patch(f'{API}/me', headers=auth, json={'unknown': 1}).status_code == 422


def test_today_matches_seeded_story(client, auth):
    t = client.get(f'{API}/today', headers=auth).json()
    assert t['name'] == 'Алекс' and t['streak']['days'] == 12
    assert t['plan']['title'] == 'Верх тела · Сила' and t['plan']['status'] == 'today'
    assert 'Жим лёжа' in t['coach_tip'] and '85 кг' in t['coach_tip']


def test_workout_flow_prefills_logs_and_reports_records(client, auth):
    plan = client.get(f'{API}/today', headers=auth).json()['plan']
    s = client.post(f'{API}/sessions', headers=auth, json={'day_id': plan['day_id']}).json()
    bench = s['exercises'][0]
    assert bench['name'] == 'Жим лёжа' and bench['suggestion']['action'] == 'increase'
    assert all(x['weight'] == 85 for x in bench['sets'])                     # pre-filled by the coach
    assert bench['previous'] == '4×8 · 82,5 кг'
    for st in bench['sets']:
        client.patch(f"{API}/sessions/{s['id']}/sets/{st['id']}", headers=auth, json={'done': True})
    added = client.post(f"{API}/sessions/{s['id']}/sets", headers=auth, json={'exercise_id': bench['exercise_id']}).json()
    assert len(added['exercises'][0]['sets']) == 5
    assert [x['position'] for e in added['exercises'] for x in e['sets']] == list(range(1, added['total_sets'] + 1))
    rep = client.post(f"{API}/sessions/{s['id']}/finish", headers=auth, json={'duration_s': 2700}).json()
    assert rep['summary']['duration_min'] == 45 and rep['summary']['kcal'] > 200
    assert rep['new_records'][0] == {'exercise_id': bench['exercise_id'], 'name': 'Жим лёжа', 'weight': 85.0, 'previous': 82.5}
    assert client.get(f'{API}/plan/week', headers=auth).json()['days'][3]['workout']['status'] == 'done'


def test_set_validation_and_ownership(client, auth, newcomer):
    s = client.post(f'{API}/sessions', headers=auth, json={'day_id': 3}).json()
    st = s['exercises'][0]['sets'][0]
    assert client.patch(f"{API}/sessions/{s['id']}/sets/{st['id']}", headers=auth, json={'weight': -1}).status_code == 422
    assert client.patch(f"{API}/sessions/{s['id']}/sets/{st['id']}", headers=auth, json={'reps': 500}).status_code == 422
    # another user can neither read nor modify it
    assert client.get(f"{API}/sessions/{s['id']}", headers=newcomer).status_code == 404
    assert client.patch(f"{API}/sessions/{s['id']}/sets/{st['id']}", headers=newcomer, json={'done': True}).status_code == 404
    assert client.post(f'{API}/sessions', headers=auth, json={'day_id': 99999}).status_code == 409   # active one exists
    assert client.delete(f"{API}/sessions/{s['id']}", headers=auth).status_code == 204
    assert client.post(f'{API}/sessions', headers=auth, json={'day_id': 99999}).status_code == 404


def test_only_active_sessions_can_be_discarded(client, auth):
    done_id = client.get(f'{API}/sessions?limit=1', headers=auth).json()['items'][0]['id']
    assert client.delete(f'{API}/sessions/{done_id}', headers=auth).status_code == 409


def test_wall_clock_duration_when_client_sends_none(client, auth):
    s = client.post(f'{API}/sessions', headers=auth, json={}).json()
    rep = client.post(f"{API}/sessions/{s['id']}/finish", headers=auth, json={}).json()
    assert rep['summary']['duration_min'] == 0 and rep['summary']['title'] == 'Свободная тренировка'


def test_logging_endpoints(client, auth):
    assert client.post(f'{API}/activity/water', headers=auth, json={'ml': 250}).json()['water_ml'] == 1850
    assert client.post(f'{API}/activity/water', headers=auth, json={'ml': -5000}).status_code == 422
    w = client.post(f'{API}/body/weight', headers=auth, json={'weight': 78.0}).json()
    assert w['current'] == 78.0
    assert client.post(f'{API}/body/weight', headers=auth, json={'weight': 78.0, 'date': '2027-01-01'}).status_code == 422
    n = client.post(f'{API}/nutrition/today', headers=auth, json={'protein_g': 20}).json()
    assert n['protein']['value'] == 138 and n['kcal'] == 138 * 4 + 180 * 4 + 52 * 9


def test_progress_ranges(client, auth):
    for rng, n in (('week', 7), ('year', 12)):
        p = client.get(f'{API}/progress?range={rng}', headers=auth).json()
        assert len(p['volume']['series']) == n
    m = client.get(f'{API}/progress?range=month', headers=auth).json()
    assert m['volume']['series'][0]['label'] == '1' and m['calendar']['first_weekday'] == 6   # 1 Nov 2026 is a Sunday
    earned = {a['key'] for a in m['achievements'] if a['earned']}
    assert earned == {'streak_12', 'run_100', 'workouts_50', 'hiit_pro'}
    assert client.get(f'{API}/progress?range=decade', headers=auth).status_code == 422


def test_enroll_switches_program(client, auth):
    plan = client.post(f'{API}/programs/couch-to-10k/enroll', headers=auth).json()
    assert plan['program']['slug'] == 'couch-to-10k' and plan['week_no'] == 1
    assert [p['slug'] for p in client.get(f'{API}/programs', headers=auth).json() if p['enrolled']] == ['couch-to-10k']
    assert client.post(f'{API}/programs/nope/enroll', headers=auth).status_code == 404


def test_openapi_lists_the_api(client):
    paths = client.get('/openapi.json').json()['paths']
    assert '/api/v1/sessions/{session_id}/finish' in paths and '/api/v1/progress' in paths
