"""Request bodies (responses are documented per endpoint and built by app.core.views)."""
from __future__ import annotations

import datetime as dt

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class Strict(BaseModel):
    model_config = ConfigDict(extra='forbid')


class RegisterIn(Strict):
    email: EmailStr
    name: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=8, max_length=200)


class LoginIn(Strict):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class GoalsIn(Strict):
    move_kcal: int | None = Field(None, ge=50, le=5000)
    exercise_min: int | None = Field(None, ge=5, le=600)
    steps: int | None = Field(None, ge=500, le=100000)
    water_ml: int | None = Field(None, ge=250, le=10000)
    workouts_month: int | None = Field(None, ge=1, le=62)
    protein_g: int | None = Field(None, ge=0, le=600)
    carbs_g: int | None = Field(None, ge=0, le=1500)
    fat_g: int | None = Field(None, ge=0, le=500)


class MePatch(Strict):
    name: str | None = Field(None, min_length=1, max_length=80)
    tz: str | None = Field(None, max_length=64)
    goals: GoalsIn | None = None


class StartSessionIn(Strict):
    day_id: int | None = None


class SetPatch(Strict):
    weight: float | None = Field(None, ge=0, le=1000)
    reps: int | None = Field(None, ge=0, le=200)
    done: bool | None = None


class AddSetIn(Strict):
    exercise_id: int


class FinishIn(Strict):
    duration_s: int | None = Field(None, ge=0, le=6 * 3600)
    avg_hr: int | None = Field(None, ge=30, le=230)
    max_hr: int | None = Field(None, ge=30, le=230)
    distance_m: int | None = Field(None, ge=0, le=300000)


class WeightIn(Strict):
    weight: float = Field(ge=25, le=400)
    date: dt.date | None = None


class WaterIn(Strict):
    ml: int = Field(ge=-2000, le=2000)


class NutritionIn(Strict):
    protein_g: int = Field(0, ge=0, le=500)
    carbs_g: int = Field(0, ge=0, le=1000)
    fat_g: int = Field(0, ge=0, le=500)
