from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class ApplicationCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    workspace_id: UUID
    environment: str = "production"


class WorkspaceApplicationCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    environment: str = "production"


class ApplicationResponse(BaseModel):
    id: str
    name: str
    api_key: str
    environment: str
    status: str


class ApplicationRead(BaseModel):
    id: UUID
    workspace_id: UUID
    name: str
    environment: str
    status: str
    api_key_prefix: str | None
    revoked_at: datetime | None
    events_24h: int
    last_event_at: datetime | None


class WorkspaceCreate(BaseModel):
    owner_id: UUID
    name: str = Field(..., min_length=1, max_length=150)
    organization: str | None = Field(None, max_length=150)
    is_synthetic: bool = False


class WorkspaceRead(BaseModel):
    id: UUID
    owner_id: UUID
    name: str
    organization: str | None
    is_synthetic: bool
    created_at: datetime
