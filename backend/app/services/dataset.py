"""
Loads one user's data into the plain dataset consumed by app.core.views, and writes
changes back. The same shape is exported as the offline demo snapshot.
"""
from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..models import BodyWeight, DailyActivity, Enrollment, Exercise, Nutrition, Program, SetLog, User, WorkoutSession

GOAL_FIELDS = ['move_kcal', 'exercise_min', 'steps', 'water_ml', 'workouts_month', 'protein_g', 'carbs_g', 'fat_g']


def user_dict(u: User) -> dict:
    return {'id': u.id, 'name': u.name, 'email': u.email, 'tz': u.tz,
            'goals': {k: getattr(u, f'goal_{k}') for k in GOAL_FIELDS}}


def set_dict(x: SetLog) -> dict:
    return {'id': x.id, 'exercise_id': x.exercise_id, 'position': x.position, 'weight': float(x.weight),
            'reps': x.reps, 'target_reps': x.target_reps, 'rest_s': x.rest_s, 'done': bool(x.done)}


def session_dict(s: WorkoutSession) -> dict:
    return {
        'id': s.id, 'program_day_id': s.program_day_id, 'title': s.title, 'kind': s.kind,
        'date': s.date.isoformat(), 'started_at': s.started_at.isoformat(timespec='seconds'), 'status': s.status,
        'duration_s': s.duration_s, 'distance_m': s.distance_m, 'kcal': s.kcal, 'avg_hr': s.avg_hr, 'max_hr': s.max_hr,
        'sets': [set_dict(x) for x in sorted(s.sets, key=lambda x: x.position)],
    }


def catalog(db: Session) -> dict:
    exercises = db.scalars(select(Exercise).order_by(Exercise.id)).all()
    programs = db.scalars(select(Program).options(selectinload(Program.days)).order_by(Program.position, Program.id)).all()
    return {
        'exercises': [{'id': e.id, 'slug': e.slug, 'name': e.name, 'muscle': e.muscle, 'equipment': e.equipment, 'cue': e.cue}
                      for e in exercises],
        'programs': [{
            'id': p.id, 'slug': p.slug, 'title': p.title, 'level': p.level, 'weeks': p.weeks, 'per_week': p.per_week,
            'minutes': p.minutes, 'color': p.color, 'icon': p.icon, 'description': p.description, 'position': p.position,
            'days': [{'id': x.id, 'day_index': x.day_index, 'offset': x.offset, 'title': x.title, 'kind': x.kind,
                      'minutes': x.minutes, 'exercises': list(x.exercises)} for x in sorted(p.days, key=lambda x: x.day_index)],
        } for p in programs],
    }


def load(db: Session, user: User) -> dict:
    uid = user.id
    en = db.scalar(select(Enrollment).where(Enrollment.user_id == uid))
    sessions = db.scalars(select(WorkoutSession).where(WorkoutSession.user_id == uid)
                          .options(selectinload(WorkoutSession.sets)).order_by(WorkoutSession.date, WorkoutSession.id)).all()
    activity = db.scalars(select(DailyActivity).where(DailyActivity.user_id == uid).order_by(DailyActivity.date)).all()
    weights = db.scalars(select(BodyWeight).where(BodyWeight.user_id == uid).order_by(BodyWeight.date)).all()
    nutrition = db.scalars(select(Nutrition).where(Nutrition.user_id == uid).order_by(Nutrition.date)).all()
    return {
        'user': user_dict(user),
        **catalog(db),
        'enrollment': {'program_id': en.program_id, 'started_on': en.started_on.isoformat()} if en else None,
        'sessions': [session_dict(s) for s in sessions],
        'activity': [{'date': a.date.isoformat(), 'move_kcal': a.move_kcal, 'exercise_min': a.exercise_min, 'steps': a.steps,
                      'sleep_min': a.sleep_min, 'water_ml': a.water_ml, 'resting_hr': a.resting_hr} for a in activity],
        'weights': [{'date': w.date.isoformat(), 'weight': float(w.weight)} for w in weights],
        'nutrition': [{'date': n.date.isoformat(), 'protein_g': n.protein_g, 'carbs_g': n.carbs_g, 'fat_g': n.fat_g}
                      for n in nutrition],
    }


def create_session(db: Session, user: User, blueprint: dict) -> WorkoutSession:
    s = WorkoutSession(
        user_id=user.id, program_day_id=blueprint['program_day_id'], title=blueprint['title'], kind=blueprint['kind'],
        date=date.fromisoformat(blueprint['date']), started_at=datetime.fromisoformat(blueprint['started_at']),
        status=blueprint['status'], duration_s=0, distance_m=blueprint['distance_m'], kcal=0,
    )
    db.add(s)
    db.flush()
    for x in blueprint['sets']:
        db.add(SetLog(session_id=s.id, exercise_id=x['exercise_id'], position=x['position'], weight=x['weight'],
                      reps=x['reps'], target_reps=x['target_reps'], rest_s=x['rest_s'], done=x['done']))
    db.commit()
    return s
