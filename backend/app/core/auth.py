import hashlib
from datetime import timedelta

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import get_session, utcnow
from app.db.models import User, UserSession


bearer_scheme = HTTPBearer(auto_error=False)


def hash_session_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


async def get_current_session(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    session: AsyncSession = Depends(get_session),
) -> UserSession:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Sign in to access account data.")
    token_session = await session.get(UserSession, hash_session_token(credentials.credentials))
    if token_session is None or token_session.expires_at <= utcnow():
        if token_session is not None:
            await session.delete(token_session)
            await session.commit()
        raise HTTPException(status_code=401, detail="Your session has expired. Please sign in again.")
    return token_session


async def get_current_user(
    token_session: UserSession = Depends(get_current_session),
    session: AsyncSession = Depends(get_session),
) -> User:
    user = await session.get(User, token_session.user_id)
    if user is None:
        raise HTTPException(status_code=401, detail="The account for this session no longer exists.")
    return user


SESSION_DURATION = timedelta(days=30)
