from typing import Annotated

from fastapi import Depends, Header, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import secrets_match
from app.db.database import get_db

bearer_scheme = HTTPBearer(auto_error=False)


def analyst_access(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> None:
    if not settings.analyst_api_token or not credentials or credentials.scheme.lower() != "bearer" or not secrets_match(credentials.credentials, settings.analyst_api_token):
        raise HTTPException(status_code=401, detail="Invalid analyst credentials", headers={"WWW-Authenticate": "Bearer"})


def admin_access(
    settings: Annotated[Settings, Depends(get_settings)],
    x_admin_token: Annotated[str | None, Header()] = None,
) -> None:
    if not secrets_match(x_admin_token, settings.admin_api_token):
        raise HTTPException(status_code=401, detail="Invalid admin credentials")


DbSession = Annotated[Session, Depends(get_db)]
Analyst = Annotated[None, Depends(analyst_access)]
Admin = Annotated[None, Depends(admin_access)]
