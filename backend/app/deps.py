"""Request dependencies: current user from the Bearer token, per-user clock helpers."""
from __future__ import annotations

from datetime import datetime

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .clock import Clock, get_clock
from .db import get_db
from .models import User
from .security import decode_token

bearer = HTTPBearer(auto_error=False)


def current_user(cred: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)) -> User:
    if cred is None or cred.scheme.lower() != 'bearer':
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, 'Not authenticated', headers={'WWW-Authenticate': 'Bearer'})
    uid = decode_token(cred.credentials)
    user = db.get(User, uid) if uid is not None else None
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, 'Invalid or expired token', headers={'WWW-Authenticate': 'Bearer'})
    return user


class UserClock:
    """'today' / 'now' for the authenticated user's zone."""

    def __init__(self, user: User = Depends(current_user), clock: Clock = Depends(get_clock)):
        self._now: datetime = clock.now(user.tz)

    @property
    def now(self) -> datetime:
        return self._now

    @property
    def today(self) -> str:
        return self._now.date().isoformat()
