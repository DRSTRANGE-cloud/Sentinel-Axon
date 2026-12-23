from datetime import datetime
from typing import Any, Dict, List, Optional
from uuid import UUID

from pydantic import AliasChoices, BaseModel, ConfigDict, Field


class EventCreate(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    application_id: UUID
    event_type: str = Field(..., max_length=50)
    user_identifier: Optional[str] = Field(None, max_length=100)
    ip_address: Optional[str] = None
    user_agent: Optional[str] = None
    device_name: Optional[str] = Field(None, max_length=100)
    location: Optional[str] = Field(None, max_length=100)
    event_metadata: Dict[str, Any] = Field(
        default_factory=dict,
        validation_alias=AliasChoices("metadata", "event_metadata"),
        serialization_alias="metadata",
    )


class EventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    application_id: UUID
    event_type: str
    created_at: datetime
    user_identifier: Optional[str]
    ip_address: Optional[str]
    user_agent: Optional[str]
    device_name: Optional[str]
    location: Optional[str]
    event_metadata: Dict[str, Any]
    risk_points: int


class EventListResponse(BaseModel):
    events: List[EventResponse]
    total: int


class UserFacet(BaseModel):
    user_identifier: str
    label: Optional[str] = None
    count: int
    last_seen: datetime


class EventTypeFacet(BaseModel):
    event_type: str
    count: int


class IpFacet(BaseModel):
    ip_address: str
    count: int


class EventFacetsResponse(BaseModel):
    users: List[UserFacet]
    event_types: List[EventTypeFacet]
    ips: List[IpFacet]
