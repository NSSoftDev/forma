"""
Streaks, achievements and the progression coach — pure functions over plain dicts.
Mirrored by app/src/demo/core.ts; tests/test_golden.py keeps both in lockstep.

Data shapes (all dates are user-local ISO strings 'YYYY-MM-DD'):
  session  {'id', 'date', 'kind', 'title', 'duration_s', 'distance_m', 'sets': [set...]}
  set      {'exercise_id', 'weight', 'reps', 'target_reps', 'done'}
  activity {'date', 'exercise_min', 'sleep_min', ...}
"""
from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from datetime import date, timedelta

from .metrics import r0, r1


def d(s: str) -> date:
    return date.fromisoformat(s)


def shift(s: str, days: int) -> str:
    return (d(s) + timedelta(days=days)).isoformat()


def fmt_num(x: float) -> str:
    """1 → '1', 2.5 → '2,5' (Russian decimal comma, no trailing zero)."""
    v = r1(x)
    return (str(int(v)) if v == int(v) else str(v)).replace('.', ',')


def plural(n: int, one: str, few: str, many: str) -> str:
    n = abs(n) % 100
    if 11 <= n <= 14:
        return many
    n %= 10
    return one if n == 1 else few if 2 <= n <= 4 else many


# ── Streaks ──────────────────────────────────────────────────────────────────

def active_dates(sessions: Iterable[Mapping], activity: Iterable[Mapping], exercise_goal: int) -> set[str]:
    """A day counts towards the streak if it has a workout or the exercise ring was closed."""
    days = {s['date'] for s in sessions}
    days |= {a['date'] for a in activity if (a.get('exercise_min') or 0) >= exercise_goal}
    return days


def current_streak(active: set[str], today: str) -> int:
    """Consecutive active days ending today — or yesterday, if today is still in progress."""
    cur = today if today in active else shift(today, -1)
    n = 0
    while cur in active:
        n += 1
        cur = shift(cur, -1)
    return n


def best_streak(active: set[str]) -> int:
    best = run = 0
    prev = None
    for day in sorted(active):
        run = run + 1 if prev is not None and shift(prev, 1) == day else 1
        best = max(best, run)
        prev = day
    return best


# ── Achievements ─────────────────────────────────────────────────────────────

ACHIEVEMENTS = [
    # key, title, icon, target
    ('streak_12', '12 дней', 'flame', 12),
    ('run_100', '100 км', 'pulse', 100),
    ('workouts_50', '50 трен.', 'dumbbell', 50),
    ('hiit_pro', 'HIIT-про', 'bolt', 10),
    ('weight_5', '−5 кг', 'trend', 5),
    ('marathon', 'Марафон', 'heart', 42.2),
]


def achievements(sessions: Sequence[Mapping], best: int, weights: Sequence[Mapping]) -> list[dict]:
    """Progress towards each badge; `weights` is the body-weight log sorted by date."""
    runs = [s for s in sessions if s['kind'] == 'run']
    run_km = sum((s.get('distance_m') or 0) for s in runs) / 1000
    longest_km = max([(s.get('distance_m') or 0) / 1000 for s in runs], default=0)
    lost = (weights[0]['weight'] - weights[-1]['weight']) if len(weights) > 1 else 0
    values = {
        'streak_12': best,
        'run_100': run_km,
        'workouts_50': len(sessions),
        'hiit_pro': sum(1 for s in sessions if s['kind'] == 'hiit'),
        'weight_5': max(lost, 0),
        'marathon': longest_km,
    }
    out = []
    for key, title, icon, target in ACHIEVEMENTS:
        v = values[key]
        out.append({
            'key': key, 'title': title, 'icon': icon,
            'earned': v >= target,
            'progress': r1(min(v, target)), 'target': target,
        })
    return out


# ── Progression coach ────────────────────────────────────────────────────────

LOWER_BODY = {'legs', 'glutes', 'back_lower'}


def weight_step(muscle: str) -> float:
    return 5.0 if muscle in LOWER_BODY else 2.5


def round_plate(w: float) -> float:
    """Round to the nearest 2.5 kg (smallest common plate pair), half up."""
    return r0(w / 2.5) * 2.5


def exercise_history(sessions: Sequence[Mapping], exercise_id: int) -> list[list[Mapping]]:
    """Done-or-attempted sets of one exercise per past session, newest session first."""
    out = []
    for s in sorted(sessions, key=lambda s: (s['date'], s['id']), reverse=True):
        sets = [x for x in s.get('sets', []) if x['exercise_id'] == exercise_id]
        if sets:
            out.append(sets)
    return out


def _top_weight(sets: Sequence[Mapping]) -> float:
    return max((float(x['weight'] or 0) for x in sets), default=0.0)


def _hit(sets: Sequence[Mapping], target_reps: int) -> bool:
    """Every planned set was completed at (or above) the target reps."""
    return bool(sets) and all(x['done'] and (x['reps'] or 0) >= target_reps for x in sets)


def progression(history: Sequence[Sequence[Mapping]], target_reps: int, muscle: str) -> dict | None:
    """
    Double-progression rule:
      • two sessions in a row with every set at target reps → add one step (2.5 / 5 kg)
      • two sessions in a row missing the target → deload 10 %
      • otherwise keep the weight
    Returns {'action', 'from', 'to'} or None when there is no history yet.
    """
    if not history:
        return None
    last = _top_weight(history[0])
    if last <= 0:
        return None
    recent = history[:2]
    if len(recent) == 2 and all(_hit(s, target_reps) for s in recent) and _top_weight(recent[1]) == last:
        return {'action': 'increase', 'from': last, 'to': last + weight_step(muscle)}
    if len(recent) == 2 and not any(_hit(s, target_reps) for s in recent):
        return {'action': 'deload', 'from': last, 'to': max(round_plate(last * 0.9), 2.5)}
    return {'action': 'keep', 'from': last, 'to': last}


def coach_messages(*, plan_exercises: Sequence[Mapping], sessions: Sequence[Mapping], week: Mapping,
                   month: Mapping, sleep_last3: Sequence[int], weight_change_30d: float | None) -> list[dict]:
    """
    Personal recommendations shown on the coach screen and the Today card.
    plan_exercises: [{'exercise_id', 'name', 'muscle', 'reps'}] of the next planned workout.
    week:  {'done', 'planned'}   month: {'done', 'goal', 'days_left'}
    """
    msgs: list[dict] = []
    if week['planned'] and week['done'] >= week['planned']:
        msgs.append({'kind': 'week', 'text': f"Отличная неделя: {week['done']} из {week['planned']} тренировок выполнено."})
    elif week['planned']:
        left = week['planned'] - week['done']
        msgs.append({'kind': 'week', 'text': f"На этой неделе осталось {left} {plural(left, 'тренировка', 'тренировки', 'тренировок')} из {week['planned']}."})

    shown = 0
    for ex in plan_exercises:
        if shown == 2:                      # at most two weight changes at a time — keep it actionable
            break
        p = progression(exercise_history(sessions, ex['exercise_id']), ex['reps'], ex['muscle'])
        if not p or p['action'] == 'keep':
            continue
        shown += 1
        if p['action'] == 'increase':
            text = f"{ex['name']}: две тренировки подряд все подходы на {ex['reps']} повторений — добавь {fmt_num(p['to'] - p['from'])} кг, до {fmt_num(p['to'])} кг."
        else:
            text = f"{ex['name']}: два раза подряд не добрал повторения — снизь вес до {fmt_num(p['to'])} кг и восстанови технику."
        msgs.append({'kind': 'progression', 'text': text, 'exercise_id': ex['exercise_id'], 'to': p['to']})

    if len(sleep_last3) == 3 and all(m < 420 for m in sleep_last3):
        avg = r0(sum(sleep_last3) / 3)
        msgs.append({'kind': 'recovery', 'text': f"Сон три ночи подряд меньше 7 часов (в среднем {avg // 60} ч {avg % 60:02d} мин). Сегодня лучше снизить интенсивность и добавить растяжку."})

    left = month['goal'] - month['done']
    if left > 0:
        per_week = r1(left / max(month['days_left'], 1) * 7)
        msgs.append({'kind': 'goal', 'text': f"До цели месяца {left} {plural(left, 'тренировка', 'тренировки', 'тренировок')} — это примерно {fmt_num(per_week)} в неделю."})
    elif month['goal']:
        msgs.append({'kind': 'goal', 'text': f"Цель месяца выполнена: {month['done']} тренировок. Можно поднять планку в профиле."})

    if weight_change_30d is not None and weight_change_30d <= -0.5:
        msgs.append({'kind': 'body', 'text': f"Минус {fmt_num(-weight_change_30d)} кг за 30 дней — хороший темп. Держи белок не ниже 1,6 г на кг веса."})
    return msgs
