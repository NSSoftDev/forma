"""
ORM models.

Dates are user-local calendar days (Date); workout start times are user-local naive
datetimes — a workout at 07:30 in Tashkent stays "07:30" whatever the server zone is.
"""
from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import JSON, Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


class User(Base):
    __tablename__ = 'users'

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(80))
    password_hash: Mapped[str] = mapped_column(String(200))
    tz: Mapped[str] = mapped_column(String(64), default='Asia/Tashkent')
    created_at: Mapped[datetime] = mapped_column(DateTime)
    # daily goals
    goal_move_kcal: Mapped[int] = mapped_column(Integer, default=600)
    goal_exercise_min: Mapped[int] = mapped_column(Integer, default=45)
    goal_steps: Mapped[int] = mapped_column(Integer, default=10000)
    goal_water_ml: Mapped[int] = mapped_column(Integer, default=2500)
    goal_workouts_month: Mapped[int] = mapped_column(Integer, default=16)
    goal_protein_g: Mapped[int] = mapped_column(Integer, default=140)
    goal_carbs_g: Mapped[int] = mapped_column(Integer, default=220)
    goal_fat_g: Mapped[int] = mapped_column(Integer, default=70)


class Exercise(Base):
    __tablename__ = 'exercises'

    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(60), unique=True)
    name: Mapped[str] = mapped_column(String(80))
    muscle: Mapped[str] = mapped_column(String(30))        # chest, back, legs, shoulders, arms, core, glutes, cardio, full
    equipment: Mapped[str] = mapped_column(String(30))     # barbell, dumbbell, machine, bodyweight, none
    cue: Mapped[str] = mapped_column(Text, default='')     # short technique tip


class Program(Base):
    __tablename__ = 'programs'

    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(60), unique=True)
    title: Mapped[str] = mapped_column(String(80))
    level: Mapped[str] = mapped_column(String(20))          # Новичок / Средний / Продвинутый / Любой
    weeks: Mapped[int] = mapped_column(Integer)
    per_week: Mapped[int] = mapped_column(Integer)
    minutes: Mapped[int] = mapped_column(Integer)
    color: Mapped[str] = mapped_column(String(20))          # accent key for the app
    icon: Mapped[str] = mapped_column(String(20))
    description: Mapped[str] = mapped_column(Text)
    position: Mapped[int] = mapped_column(Integer, default=0)

    days: Mapped[list[ProgramDay]] = relationship(back_populates='program', order_by='ProgramDay.day_index', cascade='all, delete-orphan')


class ProgramDay(Base):
    """One workout of a program's weekly cycle; `offset` is the day within the 7-day cycle."""
    __tablename__ = 'program_days'

    id: Mapped[int] = mapped_column(primary_key=True)
    program_id: Mapped[int] = mapped_column(ForeignKey('programs.id', ondelete='CASCADE'))
    day_index: Mapped[int] = mapped_column(Integer)
    offset: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(80))
    kind: Mapped[str] = mapped_column(String(20))           # strength, run, hiit, mobility
    minutes: Mapped[int] = mapped_column(Integer)
    # [{'exercise_id', 'sets', 'reps', 'rest_s'}]
    exercises: Mapped[list] = mapped_column(JSON, default=list)

    program: Mapped[Program] = relationship(back_populates='days')


class Enrollment(Base):
    __tablename__ = 'enrollments'

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id', ondelete='CASCADE'), unique=True)
    program_id: Mapped[int] = mapped_column(ForeignKey('programs.id'))
    started_on: Mapped[date] = mapped_column(Date)


class WorkoutSession(Base):
    __tablename__ = 'sessions'

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id', ondelete='CASCADE'), index=True)
    program_day_id: Mapped[int | None] = mapped_column(ForeignKey('program_days.id'), nullable=True)
    title: Mapped[str] = mapped_column(String(80))
    kind: Mapped[str] = mapped_column(String(20))
    date: Mapped[date] = mapped_column(Date, index=True)
    started_at: Mapped[datetime] = mapped_column(DateTime)
    status: Mapped[str] = mapped_column(String(10), default='done')   # active | done
    duration_s: Mapped[int] = mapped_column(Integer, default=0)
    distance_m: Mapped[int | None] = mapped_column(Integer, nullable=True)
    kcal: Mapped[int] = mapped_column(Integer, default=0)
    avg_hr: Mapped[int | None] = mapped_column(Integer, nullable=True)
    max_hr: Mapped[int | None] = mapped_column(Integer, nullable=True)

    sets: Mapped[list[SetLog]] = relationship(back_populates='session', order_by='SetLog.position', cascade='all, delete-orphan')


class SetLog(Base):
    __tablename__ = 'sets'

    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[int] = mapped_column(ForeignKey('sessions.id', ondelete='CASCADE'), index=True)
    exercise_id: Mapped[int] = mapped_column(ForeignKey('exercises.id'))
    position: Mapped[int] = mapped_column(Integer)
    weight: Mapped[float] = mapped_column(Float, default=0)
    reps: Mapped[int] = mapped_column(Integer, default=0)
    target_reps: Mapped[int] = mapped_column(Integer, default=0)
    rest_s: Mapped[int] = mapped_column(Integer, default=90)
    done: Mapped[bool] = mapped_column(Boolean, default=False)

    session: Mapped[WorkoutSession] = relationship(back_populates='sets')


class DailyActivity(Base):
    __tablename__ = 'activity'
    __table_args__ = (UniqueConstraint('user_id', 'date'),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id', ondelete='CASCADE'), index=True)
    date: Mapped[date] = mapped_column(Date)
    move_kcal: Mapped[int] = mapped_column(Integer, default=0)
    exercise_min: Mapped[int] = mapped_column(Integer, default=0)
    steps: Mapped[int] = mapped_column(Integer, default=0)
    sleep_min: Mapped[int] = mapped_column(Integer, default=0)
    water_ml: Mapped[int] = mapped_column(Integer, default=0)
    resting_hr: Mapped[int | None] = mapped_column(Integer, nullable=True)


class BodyWeight(Base):
    __tablename__ = 'body_weight'
    __table_args__ = (UniqueConstraint('user_id', 'date'),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id', ondelete='CASCADE'), index=True)
    date: Mapped[date] = mapped_column(Date)
    weight: Mapped[float] = mapped_column(Float)


class Nutrition(Base):
    __tablename__ = 'nutrition'
    __table_args__ = (UniqueConstraint('user_id', 'date'),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id', ondelete='CASCADE'), index=True)
    date: Mapped[date] = mapped_column(Date)
    protein_g: Mapped[int] = mapped_column(Integer, default=0)
    carbs_g: Mapped[int] = mapped_column(Integer, default=0)
    fat_g: Mapped[int] = mapped_column(Integer, default=0)
