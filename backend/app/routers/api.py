"""
REST API v1. Handlers stay thin: load the user's dataset, call a pure view from
app.core.views, persist changes through the ORM when the request mutates state.
"""
from __future__ import annotations

from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..clock import epoch_s
from ..core import views
from ..core.metrics import r1
from ..db import get_db
from ..deps import UserClock, current_user
from ..models import BodyWeight, DailyActivity, Enrollment, Exercise, Nutrition, Program, SetLog, User, WorkoutSession
from ..schemas import AddSetIn, FinishIn, LoginIn, MePatch, NutritionIn, RegisterIn, SetPatch, StartSessionIn, WaterIn, WeightIn
from ..security import create_token, hash_password, verify_password
from ..services import dataset

router = APIRouter(prefix='/api/v1')


def _not_found(what: str) -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, f'{what} not found')


def _own_session(db: Session, user: User, session_id: int) -> WorkoutSession:
    s = db.get(WorkoutSession, session_id)
    if s is None or s.user_id != user.id:
        raise _not_found('session')
    return s


def _view_session(db: Session, user: User, s: WorkoutSession) -> dict:
    data = dataset.load(db, user)
    return views.session_view(data, next(x for x in data['sessions'] if x['id'] == s.id))


# ── auth ─────────────────────────────────────────────────────────────────────

@router.post('/auth/register', tags=['auth'], status_code=201, summary='Create an account and get a token')
def register(body: RegisterIn, db: Session = Depends(get_db)):
    user = User(email=body.email.lower(), name=body.name.strip(), password_hash=hash_password(body.password),
                created_at=datetime.now(UTC).replace(tzinfo=None, microsecond=0))
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, 'email already registered') from None
    return {'token': create_token(user.id), 'user': dataset.user_dict(user)}


@router.post('/auth/login', tags=['auth'], summary='Exchange email + password for a token')
def login(body: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, 'wrong email or password')
    return {'token': create_token(user.id), 'user': dataset.user_dict(user)}


@router.get('/me', tags=['profile'])
def me(user: User = Depends(current_user)):
    return dataset.user_dict(user)


@router.patch('/me', tags=['profile'], summary='Update name, time zone or daily goals')
def patch_me(body: MePatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if body.name is not None:
        user.name = body.name.strip()
    if body.tz is not None:
        try:
            ZoneInfo(body.tz)
        except (ZoneInfoNotFoundError, ValueError):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, 'unknown time zone') from None
        user.tz = body.tz
    if body.goals is not None:
        for k, v in body.goals.model_dump(exclude_none=True).items():
            setattr(user, f'goal_{k}', v)
    db.commit()
    return dataset.user_dict(user)


# ── dashboard ────────────────────────────────────────────────────────────────

@router.get('/today', tags=['dashboard'], summary='Rings, vitals, today\'s plan, streak and a coach tip')
def today(user: User = Depends(current_user), c: UserClock = Depends(), db: Session = Depends(get_db)):
    return views.today_view(dataset.load(db, user), c.today)


@router.get('/week', tags=['dashboard'], summary='Active calories per day this week and recent workouts')
def week(user: User = Depends(current_user), c: UserClock = Depends(), db: Session = Depends(get_db)):
    return views.week_view(dataset.load(db, user), c.today)


@router.post('/activity/water', tags=['dashboard'], summary='Add (or remove) water for today')
def add_water(body: WaterIn, user: User = Depends(current_user), c: UserClock = Depends(), db: Session = Depends(get_db)):
    day = date.fromisoformat(c.today)
    a = db.scalar(select(DailyActivity).where(DailyActivity.user_id == user.id, DailyActivity.date == day))
    if a is None:
        a = DailyActivity(user_id=user.id, date=day)
        db.add(a)
    a.water_ml = max(0, (a.water_ml or 0) + body.ml)
    db.commit()
    return views.today_view(dataset.load(db, user), c.today)['vitals']


# ── programs & plan ──────────────────────────────────────────────────────────

@router.get('/programs', tags=['programs'])
def programs(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return views.programs_view(dataset.load(db, user))


@router.get('/programs/{slug}', tags=['programs'], summary='Program with its weekly workouts and exercises')
def program(slug: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    try:
        return views.program_view(dataset.load(db, user), slug)
    except views.NotFound:
        raise _not_found('program') from None


@router.post('/programs/{slug}/enroll', tags=['programs'], summary='Start a program today (replaces the current one)')
def enroll(slug: str, user: User = Depends(current_user), c: UserClock = Depends(), db: Session = Depends(get_db)):
    p = db.scalar(select(Program).where(Program.slug == slug))
    if p is None:
        raise _not_found('program')
    en = db.scalar(select(Enrollment).where(Enrollment.user_id == user.id))
    if en is None:
        en = Enrollment(user_id=user.id, program_id=p.id, started_on=date.fromisoformat(c.today))
        db.add(en)
    elif en.program_id != p.id:
        en.program_id, en.started_on = p.id, date.fromisoformat(c.today)
    db.commit()
    return views.plan_week_view(dataset.load(db, user), c.today)


@router.get('/plan/week', tags=['programs'], summary='This week of the enrolled program (null if none)')
def plan_week(user: User = Depends(current_user), c: UserClock = Depends(), db: Session = Depends(get_db)):
    return views.plan_week_view(dataset.load(db, user), c.today)


@router.get('/exercises', tags=['programs'])
def exercises(q: str | None = Query(None, max_length=60), muscle: str | None = Query(None, max_length=30),
              user: User = Depends(current_user), db: Session = Depends(get_db)):
    return views.exercises_view(dataset.catalog(db) | {'user': None}, q, muscle)


# ── sessions ─────────────────────────────────────────────────────────────────

@router.get('/sessions', tags=['sessions'], summary='Finished workouts, newest first')
def list_sessions(limit: int = Query(20, ge=1, le=100), offset: int = Query(0, ge=0),
                  user: User = Depends(current_user), db: Session = Depends(get_db)):
    q = (select(WorkoutSession).where(WorkoutSession.user_id == user.id, WorkoutSession.status == 'done')
         .order_by(WorkoutSession.date.desc(), WorkoutSession.started_at.desc(), WorkoutSession.id.desc()))
    total = db.scalar(select(func.count()).select_from(q.subquery()))
    rows = db.scalars(q.limit(limit).offset(offset)).all()
    return {'total': total, 'items': [views.session_summary(dataset.session_dict(s)) for s in rows]}


@router.get('/sessions/active', tags=['sessions'], summary='The workout in progress, or null')
def active_session(user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = db.scalar(select(WorkoutSession).where(WorkoutSession.user_id == user.id, WorkoutSession.status == 'active'))
    return _view_session(db, user, s) if s else None


@router.post('/sessions', tags=['sessions'], status_code=201,
             summary='Start a workout (from a program day or empty); sets are pre-filled by the coach')
def start_session(body: StartSessionIn, user: User = Depends(current_user), c: UserClock = Depends(),
                  db: Session = Depends(get_db)):
    active = db.scalar(select(WorkoutSession.id).where(WorkoutSession.user_id == user.id, WorkoutSession.status == 'active'))
    if active:
        raise HTTPException(status.HTTP_409_CONFLICT, {'message': 'another workout is in progress', 'session_id': active})
    data = dataset.load(db, user)
    try:
        bp = views.new_session(data, body.day_id, c.today, c.now.isoformat(timespec='seconds'))
    except views.NotFound:
        raise _not_found('program day') from None
    s = dataset.create_session(db, user, bp)
    return _view_session(db, user, s)


@router.get('/sessions/{session_id}', tags=['sessions'])
def get_session(session_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return _view_session(db, user, _own_session(db, user, session_id))


@router.patch('/sessions/{session_id}/sets/{set_id}', tags=['sessions'], summary='Log weight / reps / done for a set')
def patch_set(session_id: int, set_id: int, body: SetPatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = _own_session(db, user, session_id)
    st = db.get(SetLog, set_id)
    if st is None or st.session_id != s.id:
        raise _not_found('set')
    for k, v in views.validate_set_patch(body.model_dump(exclude_none=True)).items():
        setattr(st, k, v)
    db.commit()
    return _view_session(db, user, s)


@router.post('/sessions/{session_id}/sets', tags=['sessions'], status_code=201,
             summary='Add one more set of an exercise (copies the last set of that exercise)')
def add_set(session_id: int, body: AddSetIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = _own_session(db, user, session_id)
    if s.status != 'active':
        raise HTTPException(status.HTTP_409_CONFLICT, 'workout already finished')
    if db.get(Exercise, body.exercise_id) is None:
        raise _not_found('exercise')
    same = [x for x in s.sets if x.exercise_id == body.exercise_id]
    last = max(same, key=lambda x: x.position) if same else None
    # insert right after the exercise's last set, shifting later sets down
    pos = (last.position + 1) if last else (max((x.position for x in s.sets), default=0) + 1)
    for x in s.sets:
        if x.position >= pos:
            x.position += 1
    db.add(SetLog(session_id=s.id, exercise_id=body.exercise_id, position=pos,
                  weight=last.weight if last else 0, reps=last.target_reps if last else 10,
                  target_reps=last.target_reps if last else 10, rest_s=last.rest_s if last else 90, done=False))
    db.commit()
    db.refresh(s)
    return _view_session(db, user, s)


@router.post('/sessions/{session_id}/finish', tags=['sessions'],
             summary='Finish a workout: stores duration and calories, reports new records and badges')
def finish_session(session_id: int, body: FinishIn, user: User = Depends(current_user), c: UserClock = Depends(),
                   db: Session = Depends(get_db)):
    s = _own_session(db, user, session_id)
    if s.status != 'active':
        raise HTTPException(status.HTTP_409_CONFLICT, 'workout already finished')
    before = dataset.load(db, user)
    sd = next(x for x in before['sessions'] if x['id'] == s.id)
    try:
        fields = views.finish_fields(before, sd, body.duration_s, body.avg_hr, body.max_hr, body.distance_m, epoch_s(c.now))
    except views.Invalid as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from None
    for k, v in fields.items():
        setattr(s, k, v)
    db.commit()
    return views.finish_report(before, dataset.load(db, user), s.id, c.today)


@router.delete('/sessions/{session_id}', tags=['sessions'], status_code=204, summary='Discard a workout in progress')
def discard_session(session_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = _own_session(db, user, session_id)
    if s.status != 'active':
        raise HTTPException(status.HTTP_409_CONFLICT, 'only a workout in progress can be discarded')
    db.delete(s)
    db.commit()
    return Response(status_code=204)


# ── progress, coach, body, nutrition ─────────────────────────────────────────

@router.get('/progress', tags=['progress'], summary='Volume, body weight, records, calendar, badges')
def progress(range: str = Query('month', pattern='^(week|month|year)$'), user: User = Depends(current_user),
             c: UserClock = Depends(), db: Session = Depends(get_db)):
    return views.progress_view(dataset.load(db, user), c.today, range)


@router.get('/coach', tags=['progress'], summary='Personal recommendations (progression, recovery, goals)')
def coach(user: User = Depends(current_user), c: UserClock = Depends(), db: Session = Depends(get_db)):
    return views.coach_view(dataset.load(db, user), c.today)


@router.post('/body/weight', tags=['progress'], summary='Log body weight (one entry per day; later entries replace)')
def log_weight(body: WeightIn, user: User = Depends(current_user), c: UserClock = Depends(), db: Session = Depends(get_db)):
    day = body.date or date.fromisoformat(c.today)
    if day.isoformat() > c.today:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, 'date is in the future')
    w = db.scalar(select(BodyWeight).where(BodyWeight.user_id == user.id, BodyWeight.date == day))
    if w is None:
        db.add(BodyWeight(user_id=user.id, date=day, weight=r1(body.weight)))
    else:
        w.weight = r1(body.weight)
    db.commit()
    return views.progress_view(dataset.load(db, user), c.today, 'month')['weight']


@router.get('/nutrition/today', tags=['nutrition'])
def nutrition(user: User = Depends(current_user), c: UserClock = Depends(), db: Session = Depends(get_db)):
    return views.nutrition_view(dataset.load(db, user), c.today)


@router.post('/nutrition/today', tags=['nutrition'], summary='Add macros eaten today')
def add_nutrition(body: NutritionIn, user: User = Depends(current_user), c: UserClock = Depends(), db: Session = Depends(get_db)):
    day = date.fromisoformat(c.today)
    n = db.scalar(select(Nutrition).where(Nutrition.user_id == user.id, Nutrition.date == day))
    if n is None:
        n = Nutrition(user_id=user.id, date=day, protein_g=0, carbs_g=0, fat_g=0)
        db.add(n)
    n.protein_g += body.protein_g
    n.carbs_g += body.carbs_g
    n.fat_g += body.fat_g
    db.commit()
    return views.nutrition_view(dataset.load(db, user), c.today)
