from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from app.core.client_ip import normalize_ip
from app.core.deps import Analyst, DbSession
from app.core.security import hash_api_key, secrets_match
from app.models.application import Application
from app.models.event import Event
from app.repositories.application_repository import get_application
from app.repositories.event_repository import event_facets, list_events
from app.schemas.event import EventCreate, EventFacetsResponse, EventListResponse, EventResponse
from app.services.event_ingestion import ingest_event

router = APIRouter(prefix="/v1/events", tags=["Events"])
bearer_scheme = HTTPBearer(auto_error=False)


@router.post("", response_model=EventResponse, status_code=status.HTTP_201_CREATED)
def create_event(
    event_data: EventCreate,
    db: DbSession,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
):
    key = credentials.credentials if credentials and credentials.scheme.lower() == "bearer" else None
    application = get_application(db, event_data.application_id)
    key_hash = hash_api_key(key) if key else ""
    if not application or application.status != "active" or application.revoked_at is not None or not application.api_key_hash or not secrets_match(key_hash, application.api_key_hash):
        raise HTTPException(status_code=401, detail="Invalid application credentials", headers={"WWW-Authenticate": "Bearer"})
    event = Event(
        application_id=event_data.application_id,
        event_type=event_data.event_type,
        user_identifier=event_data.user_identifier,
        ip_address=normalize_ip(event_data.ip_address),
        user_agent=(event_data.user_agent or "")[:256] or None,
        device_name=event_data.device_name,
        location=event_data.location,
        event_metadata=event_data.event_metadata,
    )
    return ingest_event(db, event)


@router.get("", response_model=EventListResponse)
def get_events(
    db: DbSession,
    _analyst: Analyst,
    workspace_id: UUID | None = None,
    application_id: UUID | None = None,
    event_type: str | None = None,
    user_identifier: str | None = None,
    ip_address: str | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
    min_risk: Annotated[int | None, Query(ge=0)] = None,
    max_risk: Annotated[int | None, Query(ge=0)] = None,
    q: Annotated[str | None, Query(min_length=2, max_length=100)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    events, total = list_events(
        db,
        workspace_id=workspace_id,
        application_id=application_id,
        event_type=event_type,
        user_identifier=user_identifier,
        ip_address=ip_address,
        since=since,
        until=until,
        min_risk=min_risk,
        max_risk=max_risk,
        q=q,
        limit=limit,
        offset=offset,
    )
    return EventListResponse(events=events, total=total)


@router.get("/facets", response_model=EventFacetsResponse)
def get_event_facets(
    db: DbSession,
    _analyst: Analyst,
    workspace_id: UUID | None = None,
    application_id: UUID | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
):
    return EventFacetsResponse(
        **event_facets(
            db,
            workspace_id=workspace_id,
            application_id=application_id,
            since=since,
            until=until,
        )
    )


@router.get("/{event_id}", response_model=EventResponse)
def get_event_by_id(
    event_id: UUID,
    db: DbSession,
    _analyst: Analyst,
    workspace_id: UUID | None = None,
    application_id: UUID | None = None,
):
    query = db.query(Event).join(Application, Event.application_id == Application.id).filter(Event.id == event_id)
    if workspace_id:
        query = query.filter(Application.workspace_id == workspace_id)
    if application_id:
        query = query.filter(Event.application_id == application_id)
    event = query.first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")
    return event
