"""FastAPI application: CORS, error shape, health check, startup seeding."""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .db import Base, SessionLocal, engine
from .routers.api import router


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings.effective_secret()                    # fail fast in production without SECRET_KEY
    Base.metadata.create_all(engine)
    if settings.seed_demo:
        from .seed import ensure_demo
        with SessionLocal() as db:
            ensure_demo(db)
    yield


app = FastAPI(
    title='Forma API',
    version='1.0.0',
    description='Backend for the Forma fitness app: workouts, programs, progress analytics and a progression coach.',
    lifespan=lifespan,
)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_credentials=False,
                   allow_methods=['GET', 'POST', 'PATCH', 'DELETE'], allow_headers=['Authorization', 'Content-Type'])
app.include_router(router)


@app.get('/health', tags=['meta'])
def health():
    return {'status': 'ok'}
