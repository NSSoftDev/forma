"""Password hashing (stdlib scrypt) and JWT access tokens (HS256)."""
from __future__ import annotations

import base64
import hashlib
import hmac
import os
from datetime import UTC, datetime, timedelta

import jwt

from .config import settings

_N, _R, _P = 2 ** 14, 8, 1


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P, dklen=32)
    return f'scrypt${_N}${_R}${_P}${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}'


def verify_password(password: str, stored: str) -> bool:
    try:
        _, n, r, p, salt, digest = stored.split('$')
        calc = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt), n=int(n), r=int(r), p=int(p), dklen=32)
        return hmac.compare_digest(calc, base64.b64decode(digest))
    except (ValueError, TypeError):
        return False


def create_token(user_id: int) -> str:
    now = datetime.now(UTC)
    payload = {'sub': str(user_id), 'iat': now, 'exp': now + timedelta(minutes=settings.token_ttl_min)}
    return jwt.encode(payload, settings.effective_secret(), algorithm='HS256')


def decode_token(token: str) -> int | None:
    try:
        payload = jwt.decode(token, settings.effective_secret(), algorithms=['HS256'], options={'require': ['exp', 'sub']})
        return int(payload['sub'])
    except (jwt.PyJWTError, ValueError):
        return None
