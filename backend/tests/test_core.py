from app.core import insights
from app.core.metrics import epley_1rm, pace_label, pct_change, r0, r1, round_half_up, session_kcal, set_volume


def test_rounding_is_half_up_like_javascript():
    assert r0(2.5) == 3 and r0(3.5) == 4            # round() would give 2 and 4
    assert r1(0.25) == 0.3 and r1(1.05) == 1.1
    assert round_half_up(84.449, 1) == 84.4


def test_epley_and_volume():
    assert epley_1rm(100, 1) == 100
    assert abs(epley_1rm(100, 10) - 133.333) < 0.01
    assert epley_1rm(0, 5) == 0
    sets = [{'weight': 80, 'reps': 8, 'done': True}, {'weight': 80, 'reps': 6, 'done': False}]
    assert set_volume(sets) == 640


def test_kcal_and_pace():
    assert session_kcal('strength', 3600, 80) == 400                  # 5 MET × 80 kg × 1 h
    assert session_kcal('run', 1800, 70, 5000) > session_kcal('run', 1800, 70, 4000)
    assert pace_label(1452) == '24:12'
    assert pct_change(118, 100) == 18 and pct_change(95, 100) == -5 and pct_change(1, 0) is None


def test_streaks():
    active = {'2026-11-09', '2026-11-10', '2026-11-11', '2026-11-05'}
    assert insights.current_streak(active, '2026-11-12') == 3          # today not active yet → count from yesterday
    assert insights.current_streak(active | {'2026-11-12'}, '2026-11-12') == 4
    assert insights.current_streak(active, '2026-11-14') == 0
    assert insights.best_streak(active) == 3


def S(weight, reps, target=8, done=True):
    return {'exercise_id': 1, 'weight': weight, 'reps': reps, 'target_reps': target, 'done': done}


def test_progression_rules():
    hit = [S(80, 8), S(80, 8)]
    miss = [S(80, 8), S(80, 6)]
    assert insights.progression([], 8, 'chest') is None
    assert insights.progression([hit, hit], 8, 'chest') == {'action': 'increase', 'from': 80, 'to': 82.5}
    assert insights.progression([hit, hit], 8, 'legs')['to'] == 85        # lower body: +5 kg
    assert insights.progression([hit, miss], 8, 'chest')['action'] == 'keep'
    assert insights.progression([miss, miss], 8, 'chest') == {'action': 'deload', 'from': 80, 'to': 72.5}
    # an increase needs both sessions at the same top weight
    assert insights.progression([hit, [S(77.5, 8), S(77.5, 8)]], 8, 'chest')['action'] == 'keep'


def test_russian_formatting():
    assert insights.fmt_num(2.5) == '2,5' and insights.fmt_num(85.0) == '85'
    assert [insights.plural(n, 'тренировка', 'тренировки', 'тренировок') for n in (1, 3, 5, 11, 21)] == \
        ['тренировка', 'тренировки', 'тренировок', 'тренировок', 'тренировка']


def test_coach_shows_at_most_two_weight_changes():
    hist = [{'id': i, 'date': f'2026-11-0{i}', 'kind': 'strength', 'sets': [
        {'exercise_id': e, 'weight': 50, 'reps': 10, 'target_reps': 10, 'done': True} for e in (1, 2, 3)]} for i in (1, 2)]
    msgs = insights.coach_messages(
        plan_exercises=[{'exercise_id': e, 'name': f'E{e}', 'muscle': 'chest', 'reps': 10} for e in (1, 2, 3)],
        sessions=hist, week={'done': 1, 'planned': 4}, month={'done': 5, 'goal': 16, 'days_left': 10},
        sleep_last3=[400, 390, 410], weight_change_30d=None)
    kinds = [m['kind'] for m in msgs]
    assert kinds.count('progression') == 2 and 'recovery' in kinds
