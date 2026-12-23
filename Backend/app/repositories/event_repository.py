from datetime import datetime
from uuid import UUID

from sqlalchemy import Text, cast, func, or_
from sqlalchemy.orm import Query, Session

from app.core.client_ip import normalize_ip
from app.models.application import Application
from app.models.event import Event


def recent_for_application(db: Session, application_id: UUID, since: datetime | None = None) -> list[Event]:
    query = db.query(Event).filter(Event.application_id == application_id)
    if since is not None:
        query = query.filter(Event.created_at >= since)
    return query.order_by(Event.created_at.asc()).all()


def prior_user_events(db: Session, application_id: UUID, user_identifier: str, ip_address, before: datetime) -> list[Event]:
    query = (
        db.query(Event)
        .filter(
            Event.application_id == application_id,
            Event.user_identifier == user_identifier,
            Event.created_at < before,
        )
        .order_by(Event.created_at.asc())
    )
    first = query.first()
    if first is None or ip_address is None:
        return [first] if first is not None else []
    seen_ip = query.filter(Event.ip_address == ip_address).first()
    return [first] if seen_ip is None or seen_ip.id == first.id else [first, seen_ip]


def latest_for_application(db: Session, application_id: UUID, limit: int) -> list[Event]:
    return (
        db.query(Event)
        .filter(Event.application_id == application_id)
        .order_by(Event.created_at.desc())
        .limit(limit)
        .all()
    )


def add_event(db: Session, event: Event) -> Event:
    db.add(event)
    db.flush()
    return event


def escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def apply_event_scope(
    query: Query,
    *,
    workspace_id: UUID | None = None,
    application_id: UUID | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
) -> Query:
    if workspace_id is not None:
        query = query.filter(Application.workspace_id == workspace_id)
    if application_id is not None:
        query = query.filter(Event.application_id == application_id)
    if since is not None:
        query = query.filter(Event.created_at >= since)
    if until is not None:
        query = query.filter(Event.created_at <= until)
    return query


def list_events(
    db: Session,
    *,
    workspace_id: UUID | None = None,
    application_id: UUID | None = None,
    event_type: str | None = None,
    user_identifier: str | None = None,
    ip_address: str | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
    min_risk: int | None = None,
    max_risk: int | None = None,
    q: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[Event], int]:
    query = db.query(Event).join(Application, Event.application_id == Application.id)
    query = apply_event_scope(
        query,
        workspace_id=workspace_id,
        application_id=application_id,
        since=since,
        until=until,
    )
    if event_type:
        query = query.filter(Event.event_type == event_type)
    if user_identifier:
        query = query.filter(Event.user_identifier == user_identifier)
    if ip_address:
        normalized_ip = normalize_ip(ip_address)
        if normalized_ip is None:
            return [], 0
        query = query.filter(Event.ip_address == normalized_ip)
    if min_risk is not None:
        query = query.filter(Event.risk_points >= min_risk)
    if max_risk is not None:
        query = query.filter(Event.risk_points <= max_risk)
    if q:
        needle = q.strip()
        if needle:
            patterns = [f"%{escape_like(needle)}%"]
            underscored = needle.replace(" ", "_")
            if underscored != needle:
                patterns.append(f"%{escape_like(underscored)}%")
            clauses = []
            for pattern in patterns:
                clauses.extend([
                    Event.event_type.ilike(pattern, escape="\\"),
                    Event.user_identifier.ilike(pattern, escape="\\"),
                    cast(Event.ip_address, Text).ilike(pattern, escape="\\"),
                    Event.user_agent.ilike(pattern, escape="\\"),
                    cast(Event.event_metadata, Text).ilike(pattern, escape="\\"),
                ])
            query = query.filter(or_(*clauses))

    total = query.count()
    events = query.order_by(Event.created_at.desc()).offset(offset).limit(limit).all()
    return events, total


def event_facets(
    db: Session,
    *,
    workspace_id: UUID | None = None,
    application_id: UUID | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
) -> dict:
    # Top 100 users ordered by most recent activity.
    user_rows = (
        apply_event_scope(
            db.query(
                Event.user_identifier.label("user_identifier"),
                func.count(Event.id).label("count"),
                func.max(Event.created_at).label("last_seen"),
            ).join(Application, Event.application_id == Application.id),
            workspace_id=workspace_id,
            application_id=application_id,
            since=since,
            until=until,
        )
        .filter(Event.user_identifier.isnot(None))
        .group_by(Event.user_identifier)
        .order_by(func.max(Event.created_at).desc(), Event.user_identifier.asc())
        .limit(100)
        .all()
    )

    labels_by_user: dict[str, str | None] = {}
    if user_rows:
        user_ids = [row.user_identifier for row in user_rows]
        latest_label_rows = (
            apply_event_scope(
                db.query(
                    Event.user_identifier,
                    Event.event_metadata["user_label"].astext.label("user_label"),
                )
                .join(Application, Event.application_id == Application.id)
                .filter(Event.user_identifier.in_(user_ids)),
                workspace_id=workspace_id,
                application_id=application_id,
                since=since,
                until=until,
            )
            .distinct(Event.user_identifier)
            .order_by(Event.user_identifier.asc(), Event.created_at.desc(), Event.id.desc())
            .all()
        )
        for row in latest_label_rows:
            raw = row.user_label
            labels_by_user[row.user_identifier] = raw.strip() if isinstance(raw, str) and raw.strip() else None

    users = [
        {
            "user_identifier": row.user_identifier,
            "label": labels_by_user.get(row.user_identifier),
            "count": int(row.count),
            "last_seen": row.last_seen,
        }
        for row in user_rows
    ]

    event_type_rows = (
        apply_event_scope(
            db.query(
                Event.event_type.label("event_type"),
                func.count(Event.id).label("count"),
            ).join(Application, Event.application_id == Application.id),
            workspace_id=workspace_id,
            application_id=application_id,
            since=since,
            until=until,
        )
        .group_by(Event.event_type)
        .order_by(func.count(Event.id).desc(), Event.event_type.asc())
        .all()
    )
    event_types = [
        {"event_type": row.event_type, "count": int(row.count)}
        for row in event_type_rows
    ]

    ip_text = func.host(Event.ip_address)
    ip_rows = (
        apply_event_scope(
            db.query(
                ip_text.label("ip_address"),
                func.count(Event.id).label("count"),
            ).join(Application, Event.application_id == Application.id),
            workspace_id=workspace_id,
            application_id=application_id,
            since=since,
            until=until,
        )
        .filter(Event.ip_address.isnot(None))
        .group_by(ip_text)
        .order_by(func.count(Event.id).desc(), ip_text.asc())
        .limit(20)
        .all()
    )
    ips = [
        {"ip_address": row.ip_address, "count": int(row.count)}
        for row in ip_rows
    ]

    return {"users": users, "event_types": event_types, "ips": ips}
