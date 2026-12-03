"""
API response builders — pure functions over one user's dataset.

The FastAPI layer loads the dataset from the database (services/dataset.py) and calls
these functions; the app's offline demo runs a TypeScript port of this module
(app/src/demo/views.ts) over a snapshot of the same dataset. tests/test_golden.py
records responses for a fixed date, and the app's test suite replays them against the
port, so the demo can never drift from the real API.

Dataset shape (see services/dataset.py):
  {'user': {...goals}, 'exercises': [...], 'programs': [{..., 'days': [...]}],
   'enrollment': {...} | None, 'sessions': [{..., 'sets': [...]}],
   'activity': [...], 'weights': [...], 'nutrition': [...]}
"""
from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import date, timedelta
from typing import Any

from . import insights
from .insights import d, fmt_num, shift
from .metrics import epley_1rm, five_k_time, pace_label, pct_change, r0, r1, session_kcal, set_volume

Data = Mapping[str, Any]
WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
KEY_LIFTS = ['bench-press', 'squat', 'deadlift']


class NotFound(Exception):
    pass


class Invalid(Exception):
    pass


# ── lookups ──────────────────────────────────────────────────────────────────

def _ex(data: Data, exercise_id: int) -> Mapping:
    for e in data['exercises']:
        if e['id'] == exercise_id:
            return e
    raise NotFound('exercise')


def _program_by_id(data: Data, program_id: int) -> Mapping:
    for p in data['programs']:
        if p['id'] == program_id:
            return p
    raise NotFound('program')


def _day(data: Data, day_id: int) -> tuple[Mapping, Mapping]:
    for p in data['programs']:
        for day in p['days']:
            if day['id'] == day_id:
                return p, day
    raise NotFound('program day')


def _done(data: Data) -> list[Mapping]:
    return [s for s in data['sessions'] if s['status'] == 'done']


def _activity(data: Data, day: str) -> Mapping:
    for a in data['activity']:
        if a['date'] == day:
            return a
    return {'date': day, 'move_kcal': 0, 'exercise_min': 0, 'steps': 0, 'sleep_min': 0, 'water_ml': 0, 'resting_hr': None}


def _monday(day: str) -> str:
    return shift(day, -d(day).weekday())


def _body_weight(data: Data, day: str) -> float:
    past = [w for w in data['weights'] if w['date'] <= day]
    return past[-1]['weight'] if past else 75.0


# ── plan schedule ────────────────────────────────────────────────────────────

def scheduled(data: Data, day: str) -> tuple[Mapping, Mapping] | None:
    """(program, program_day) planned for a calendar day by the user's enrollment."""
    en = data.get('enrollment')
    if not en or day < en['started_on']:
        return None
    program = _program_by_id(data, en['program_id'])
    elapsed = (d(day) - d(en['started_on'])).days
    if elapsed // 7 >= program['weeks']:
        return None
    for pd in program['days']:
        if pd['offset'] == elapsed % 7:
            return program, pd
    return None


def _session_for(data: Data, day_id: int, day: str) -> Mapping | None:
    for s in data['sessions']:
        if s['program_day_id'] == day_id and s['date'] == day:
            return s
    return None


def _plan_item(data: Data, day: str, today: str) -> dict | None:
    hit = scheduled(data, day)
    if not hit:
        return None
    program, pd = hit
    s = _session_for(data, pd['id'], day)
    if s and s['status'] == 'done':
        status = 'done'
    elif day == today:
        status = 'today'
    elif day < today:
        status = 'missed'
    else:
        status = 'upcoming'
    return {
        'day_id': pd['id'], 'title': pd['title'], 'kind': pd['kind'], 'minutes': pd['minutes'],
        'exercises_count': len(pd['exercises']), 'program_title': program['title'], 'status': status,
        'session_id': s['id'] if s else None,
    }


# ── summaries ────────────────────────────────────────────────────────────────

def session_summary(s: Mapping) -> dict:
    strength = s['kind'] == 'strength'
    return {
        'id': s['id'], 'title': s['title'], 'kind': s['kind'], 'date': s['date'],
        'start_time': s['started_at'][11:16],
        'duration_min': r0(s['duration_s'] / 60),
        'kcal': s['kcal'],
        'distance_km': r1(s['distance_m'] / 1000) if s.get('distance_m') else None,
        'volume_kg': r0(set_volume(s['sets'])) if strength else None,
    }


def _rings(data: Data, a: Mapping) -> dict:
    g = data['user']['goals']
    return {
        'move': {'value': a['move_kcal'], 'goal': g['move_kcal']},
        'exercise': {'value': a['exercise_min'], 'goal': g['exercise_min']},
        'steps': {'value': a['steps'], 'goal': g['steps']},
    }


def _month_goal(data: Data, today: str) -> dict:
    month = today[:7]
    t = d(today)
    nxt = date(t.year + (t.month == 12), t.month % 12 + 1, 1)
    return {
        'done': sum(1 for s in _done(data) if s['date'][:7] == month),
        'goal': data['user']['goals']['workouts_month'],
        'days_left': (nxt - t).days - 1,
    }


def _streaks(data: Data, today: str) -> dict:
    active = insights.active_dates(_done(data), data['activity'], data['user']['goals']['exercise_min'])
    return {'days': insights.current_streak(active, today), 'best': insights.best_streak(active)}


# ── endpoints ────────────────────────────────────────────────────────────────

def today_view(data: Data, today: str) -> dict:
    a = _activity(data, today)
    plan = _plan_item(data, today, today)
    if plan is None:
        for i in range(1, 8):
            nxt = _plan_item(data, shift(today, i), today)
            if nxt:
                plan = {**nxt, 'date': shift(today, i)}
                break
    else:
        plan = {**plan, 'date': today}
    tips = coach_view(data, today)['messages']
    tip = next((m for m in tips if m['kind'] == 'progression'), tips[0] if tips else None)
    return {
        'date': today,
        'name': data['user']['name'].split(' ')[0],
        'streak': _streaks(data, today),
        'rings': _rings(data, a),
        'vitals': {
            'resting_hr': a['resting_hr'], 'sleep_min': a['sleep_min'],
            'water_ml': a['water_ml'], 'water_goal': data['user']['goals']['water_ml'],
        },
        'plan': plan,
        'month_goal': _month_goal(data, today),
        'coach_tip': tip['text'] if tip else None,
    }


def week_view(data: Data, today: str) -> dict:
    mon = _monday(today)
    days = []
    for i in range(7):
        day = shift(mon, i)
        days.append({'date': day, 'weekday': WEEKDAYS[i], 'active_kcal': _activity(data, day)['move_kcal'] if day <= today else 0})
    elapsed = d(today).weekday() + 1
    this_week = sum(x['active_kcal'] for x in days[:elapsed])
    prev_week = sum(_activity(data, shift(mon, i - 7))['move_kcal'] for i in range(elapsed))
    recent = sorted(_done(data), key=lambda s: (s['date'], s['started_at'], s['id']), reverse=True)[:5]
    return {
        'days': days, 'total_kcal': this_week, 'change_pct': pct_change(this_week, prev_week),
        'sessions': [session_summary(s) for s in recent],
    }


def programs_view(data: Data) -> list[dict]:
    en = data.get('enrollment')
    return [{
        'slug': p['slug'], 'title': p['title'], 'level': p['level'], 'weeks': p['weeks'], 'per_week': p['per_week'],
        'minutes': p['minutes'], 'color': p['color'], 'icon': p['icon'], 'description': p['description'],
        'enrolled': bool(en and en['program_id'] == p['id']),
    } for p in sorted(data['programs'], key=lambda p: (p['position'], p['id']))]


def program_view(data: Data, slug: str) -> dict:
    for p in programs_view(data):
        if p['slug'] == slug:
            src = next(x for x in data['programs'] if x['slug'] == slug)
            days = [{
                'id': pd['id'], 'day_index': pd['day_index'], 'title': pd['title'], 'kind': pd['kind'], 'minutes': pd['minutes'],
                'exercises': [{
                    'exercise_id': e['exercise_id'], 'name': _ex(data, e['exercise_id'])['name'],
                    'muscle': _ex(data, e['exercise_id'])['muscle'], 'sets': e['sets'], 'reps': e['reps'], 'rest_s': e['rest_s'],
                } for e in pd['exercises']],
            } for pd in src['days']]
            return {**p, 'days': days}
    raise NotFound('program')


def plan_week_view(data: Data, today: str) -> dict | None:
    en = data.get('enrollment')
    if not en:
        return None
    program = _program_by_id(data, en['program_id'])
    mon = _monday(today)
    days = [{'date': shift(mon, i), 'weekday': WEEKDAYS[i], 'workout': _plan_item(data, shift(mon, i), today)} for i in range(7)]
    planned_ids = {pd['id'] for pd in program['days']}
    done = sum(1 for s in _done(data) if s['program_day_id'] in planned_ids and s['date'] >= en['started_on'])
    total = program['weeks'] * program['per_week']
    week_no = min((d(today) - d(en['started_on'])).days // 7 + 1, program['weeks'])
    return {
        'program': {'slug': program['slug'], 'title': program['title'], 'weeks': program['weeks']},
        'week_no': max(week_no, 1), 'progress_pct': min(r0(done / total * 100), 100) if total else 0,
        'days': days,
    }


def _history_label(sets: Sequence[Mapping]) -> str:
    done = [x for x in sets if x['done']]
    if not done:
        return ''
    top = max(x['weight'] for x in done)
    reps = [x['reps'] for x in done if x['weight'] == top]
    return f"{len(done)}×{max(reps)} · {fmt_num(top)} кг"


def session_view(data: Data, s: Mapping) -> dict:
    past = [x for x in _done(data) if x['id'] != s['id'] and (x['date'], x['id']) < (s['date'], s['id'])]
    groups: list[dict] = []
    by_ex: dict[int, dict] = {}
    for st in sorted(s['sets'], key=lambda x: x['position']):
        g = by_ex.get(st['exercise_id'])
        if g is None:
            e = _ex(data, st['exercise_id'])
            hist = insights.exercise_history(past, e['id'])
            sug = insights.progression(hist, st['target_reps'], e['muscle'])
            g = by_ex[st['exercise_id']] = {
                'exercise_id': e['id'], 'name': e['name'], 'muscle': e['muscle'], 'cue': e['cue'],
                'rest_s': st['rest_s'], 'target_reps': st['target_reps'],
                'previous': _history_label(hist[0]) if hist else None,
                'suggestion': sug, 'sets': [],
            }
            groups.append(g)
        g['sets'].append({'id': st['id'], 'position': st['position'], 'weight': st['weight'], 'reps': st['reps'],
                          'target_reps': st['target_reps'], 'done': st['done']})
    return {
        'id': s['id'], 'title': s['title'], 'kind': s['kind'], 'status': s['status'], 'date': s['date'],
        'started_at': s['started_at'], 'duration_s': s['duration_s'], 'kcal': s['kcal'],
        'avg_hr': s['avg_hr'], 'max_hr': s['max_hr'],
        'distance_km': r1(s['distance_m'] / 1000) if s.get('distance_m') else None,
        'volume_kg': r0(set_volume(s['sets'])),
        'done_sets': sum(1 for x in s['sets'] if x['done']), 'total_sets': len(s['sets']),
        'exercises': groups,
    }


def new_session(data: Data, day_id: int | None, today: str, now: str) -> dict:
    """Blueprint of a session started now; sets are pre-filled with the coach's suggested weight."""
    if day_id is None:
        return {'program_day_id': None, 'title': 'Свободная тренировка', 'kind': 'strength', 'date': today,
                'started_at': now, 'status': 'active', 'duration_s': 0, 'distance_m': None, 'kcal': 0,
                'avg_hr': None, 'max_hr': None, 'sets': []}
    _, pd = _day(data, day_id)
    sets, pos = [], 0
    for item in pd['exercises']:
        e = _ex(data, item['exercise_id'])
        sug = insights.progression(insights.exercise_history(_done(data), e['id']), item['reps'], e['muscle'])
        weight = sug['to'] if sug else 0.0
        for _ in range(item['sets']):
            pos += 1
            sets.append({'exercise_id': e['id'], 'position': pos, 'weight': weight, 'reps': item['reps'],
                         'target_reps': item['reps'], 'rest_s': item['rest_s'], 'done': False})
    return {'program_day_id': pd['id'], 'title': pd['title'], 'kind': pd['kind'], 'date': today, 'started_at': now,
            'status': 'active', 'duration_s': 0, 'distance_m': None, 'kcal': 0, 'avg_hr': None, 'max_hr': None, 'sets': sets}


def validate_set_patch(patch: Mapping) -> dict:
    out = {}
    if patch.get('weight') is not None:
        w = float(patch['weight'])
        if not 0 <= w <= 1000:
            raise Invalid('weight must be between 0 and 1000 kg')
        out['weight'] = r1(w)
    if patch.get('reps') is not None:
        r = int(patch['reps'])
        if not 0 <= r <= 200:
            raise Invalid('reps must be between 0 and 200')
        out['reps'] = r
    if patch.get('done') is not None:
        out['done'] = bool(patch['done'])
    return out


def finish_fields(data: Data, s: Mapping, duration_s: int | None, avg_hr: int | None, max_hr: int | None,
                  distance_m: int | None, now_s: int) -> dict:
    """Fields to store when a session ends: duration (client timer or wall clock) and calories."""
    started = d(s['started_at'][:10])
    secs = s['started_at'][11:19].split(':')
    start_s = (started.toordinal() * 86400) + int(secs[0]) * 3600 + int(secs[1]) * 60 + int(secs[2])
    dur = duration_s if duration_s is not None else max(now_s - start_s, 0)
    if dur < 0 or dur > 6 * 3600:
        raise Invalid('duration must be between 0 and 6 hours')
    dist = distance_m if distance_m is not None else s.get('distance_m')
    return {'status': 'done', 'duration_s': dur, 'distance_m': dist, 'avg_hr': avg_hr, 'max_hr': max_hr,
            'kcal': session_kcal(s['kind'], dur, _body_weight(data, s['date']), dist)}


def finish_report(before: Data, after: Data, session_id: int, today: str) -> dict:
    """Records broken and badges unlocked by finishing a session."""
    s = next(x for x in after['sessions'] if x['id'] == session_id)
    prev = [x for x in _done(before) if x['id'] != session_id]
    records = []
    seen = []
    for st in sorted(s['sets'], key=lambda x: x['position']):
        if st['exercise_id'] in seen:
            continue
        seen.append(st['exercise_id'])
        new_best = max((x['weight'] for x in s['sets'] if x['exercise_id'] == st['exercise_id'] and x['done']), default=0)
        old_best = max((x['weight'] for p in prev for x in p['sets'] if x['exercise_id'] == st['exercise_id'] and x['done']), default=0)
        if new_best > 0 and old_best > 0 and new_best > old_best:
            records.append({'exercise_id': st['exercise_id'], 'name': _ex(after, st['exercise_id'])['name'],
                            'weight': new_best, 'previous': old_best})
    was = {a['key'] for a in progress_view(before, today, 'month')['achievements'] if a['earned']}
    now_earned = [a for a in progress_view(after, today, 'month')['achievements'] if a['earned'] and a['key'] not in was]
    return {'session': session_view(after, s), 'summary': session_summary(s), 'new_records': records, 'unlocked': now_earned}


def _best_weight(sessions: Sequence[Mapping], exercise_id: int) -> float:
    return max((x['weight'] for s in sessions for x in s['sets'] if x['exercise_id'] == exercise_id and x['done']), default=0)


def _best_5k(sessions: Sequence[Mapping]) -> float | None:
    times = [t for t in (five_k_time(s.get('distance_m') or 0, s['duration_s']) for s in sessions if s['kind'] == 'run') if t]
    return min(times) if times else None


def progress_view(data: Data, today: str, rng: str) -> dict:
    if rng not in ('week', 'month', 'year'):
        raise Invalid('range must be week, month or year')
    done = _done(data)
    t = d(today)
    buckets: list[tuple[str, str, str]] = []           # (label, start, end) inclusive
    if rng == 'week':
        mon = _monday(today)
        buckets = [(WEEKDAYS[i], shift(mon, i), shift(mon, i)) for i in range(7)]
        start = mon
    elif rng == 'month':
        first = today[:8] + '01'
        start = first
        wk = _monday(first)
        while wk[:7] <= today[:7]:
            lo = max(wk, first)
            hi = min(shift(wk, 6), shift(date(t.year + (t.month == 12), t.month % 12 + 1, 1).isoformat(), -1))
            buckets.append((str(d(lo).day) if lo == hi else f"{d(lo).day}–{d(hi).day}", lo, hi))
            wk = shift(wk, 7)
    else:
        y, m = t.year, t.month
        months = []
        for _ in range(12):
            months.append((y, m))
            y, m = (y - 1, 12) if m == 1 else (y, m - 1)
        for y, m in reversed(months):
            lo = date(y, m, 1)
            hi = date(y + (m == 12), m % 12 + 1, 1) - timedelta(days=1)
            buckets.append((MONTHS[m - 1], lo.isoformat(), hi.isoformat()))
        start = buckets[0][1]

    series = []
    for label, lo, hi in buckets:
        vol = sum(set_volume(s['sets']) for s in done if lo <= s['date'] <= hi and s['date'] <= today)
        series.append({'label': label, 'value': r0(vol)})

    span = {'week': 7, 'month': 30, 'year': 365}[rng]
    wstart = shift(today, -span + 1)
    wseries = [{'date': w['date'], 'value': w['weight']} for w in data['weights'] if wstart <= w['date'] <= today]
    current = data['weights'][-1]['weight'] if data['weights'] else None
    change = r1(wseries[-1]['value'] - wseries[0]['value']) if len(wseries) > 1 else 0

    before = [s for s in done if s['date'] < start]
    records = []
    for slug in KEY_LIFTS:
        ex = next((e for e in data['exercises'] if e['slug'] == slug), None)
        if not ex:
            continue
        best = _best_weight(done, ex['id'])
        if not best:
            continue
        old = _best_weight(before, ex['id'])
        delta = best - old if old else 0
        records.append({'name': ex['name'], 'value': f"{fmt_num(best)} кг",
                        'delta': f"+{fmt_num(delta)}" if delta > 0 else None})
    b5 = _best_5k(done)
    if b5:
        old5 = _best_5k(before)
        records.append({'name': 'Бег 5 км', 'value': pace_label(b5),
                        'delta': f"−{pace_label(old5 - b5)}" if old5 and old5 - b5 >= 1 else None})

    cal_month = today[:7]
    counts: dict[str, int] = {}
    for s in done:
        if s['date'][:7] == cal_month:
            counts[s['date']] = counts.get(s['date'], 0) + 1

    # strength trend: best e1RM of key lifts, last 8 weeks vs the 8 weeks before
    def e1rm_sum(lo: str, hi: str) -> float:
        total = 0.0
        for slug in KEY_LIFTS:
            ex = next((e for e in data['exercises'] if e['slug'] == slug), None)
            if ex:
                total += max((epley_1rm(x['weight'], x['reps']) for s in done if lo <= s['date'] <= hi
                              for x in s['sets'] if x['exercise_id'] == ex['id'] and x['done']), default=0)
        return total
    recent = e1rm_sum(shift(today, -55), today)
    earlier = e1rm_sum(shift(today, -111), shift(today, -56))

    best = _streaks(data, today)['best']
    return {
        'range': rng,
        'volume': {'total': sum(x['value'] for x in series), 'series': series},
        'weight': {'current': current, 'change': change, 'series': wseries},
        'records': records,
        'calendar': {'month': cal_month, 'first_weekday': d(cal_month + '-01').weekday(),
                     'days': [{'date': k, 'count': counts[k]} for k in sorted(counts)]},
        'achievements': insights.achievements(done, best, data['weights']),
        'strength_change_pct': pct_change(recent, earlier),
        'workouts': sum(1 for s in done if start <= s['date'] <= today),
    }


def coach_view(data: Data, today: str) -> dict:
    plan = None
    for i in range(0, 8):
        hit = scheduled(data, shift(today, i))
        if hit and hit[1]['kind'] == 'strength':
            s = _session_for(data, hit[1]['id'], shift(today, i))
            if not (s and s['status'] == 'done'):
                plan = hit[1]
                break
    plan_exercises = []
    if plan:
        for item in plan['exercises']:
            e = _ex(data, item['exercise_id'])
            plan_exercises.append({'exercise_id': e['id'], 'name': e['name'], 'muscle': e['muscle'], 'reps': item['reps']})
    mon = _monday(today)
    week_items = [x for x in (_plan_item(data, shift(mon, i), today) for i in range(7)) if x]
    sleep = [_activity(data, shift(today, -i))['sleep_min'] for i in range(3)]
    w30 = [w for w in data['weights'] if shift(today, -30) <= w['date'] <= today]
    return {
        'coach': {'name': 'Тренер Forma', 'subtitle': 'рекомендации по вашим данным'},
        'messages': insights.coach_messages(
            plan_exercises=plan_exercises, sessions=_done(data),
            week={'done': sum(1 for x in week_items if x['status'] == 'done'), 'planned': len(week_items)},
            month=_month_goal(data, today), sleep_last3=sleep,
            weight_change_30d=r1(w30[-1]['weight'] - w30[0]['weight']) if len(w30) > 1 else None,
        ),
    }


def nutrition_view(data: Data, today: str) -> dict:
    n = next((x for x in data['nutrition'] if x['date'] == today), {'protein_g': 0, 'carbs_g': 0, 'fat_g': 0})
    g = data['user']['goals']
    return {
        'date': today,
        'protein': {'value': n['protein_g'], 'goal': g['protein_g']},
        'carbs': {'value': n['carbs_g'], 'goal': g['carbs_g']},
        'fat': {'value': n['fat_g'], 'goal': g['fat_g']},
        'kcal': n['protein_g'] * 4 + n['carbs_g'] * 4 + n['fat_g'] * 9,
    }


def exercises_view(data: Data, q: str | None, muscle: str | None) -> list[dict]:
    ql = (q or '').strip().lower()
    return [{'id': e['id'], 'slug': e['slug'], 'name': e['name'], 'muscle': e['muscle'], 'equipment': e['equipment']}
            for e in sorted(data['exercises'], key=lambda e: e['name'])
            if (not ql or ql in e['name'].lower()) and (not muscle or e['muscle'] == muscle)]


def me_view(data: Data) -> dict:
    u = data['user']
    return {'id': u['id'], 'name': u['name'], 'email': u['email'], 'tz': u['tz'], 'goals': dict(u['goals'])}
