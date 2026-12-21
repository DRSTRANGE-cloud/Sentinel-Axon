from __future__ import annotations

import json
from datetime import datetime, timezone
from io import BytesIO
from textwrap import wrap
from typing import Any

from sqlalchemy.orm import Session

from app.models.agent_output import AgentOutput
from app.models.application import Application
from app.models.incident import Incident
from app.repositories.incident_repository import linked_events


SENSITIVE_KEY_PARTS = ("password", "secret", "token", "api_key", "apikey", "authorization")


def build_incident_report_pdf(db: Session, incident: Incident) -> bytes:
    application = db.query(Application).filter(Application.id == incident.application_id).first()
    application_name = application.name if application else None
    events = linked_events(db, incident.id)
    all_outputs = (
        db.query(AgentOutput)
        .filter(AgentOutput.incident_id == incident.id)
        .order_by(AgentOutput.started_at.desc())
        .all()
    )
    stage_order = {"log_analysis": 0, "threat_investigation": 1, "response_recommendation": 2}
    if all_outputs:
        latest_run_id = all_outputs[0].run_id
        agent_outputs = sorted(
            (row for row in all_outputs if row.run_id == latest_run_id),
            key=lambda row: stage_order.get(row.stage, 99),
        )
    else:
        agent_outputs = []
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    metadata = _redact_mapping(incident.incident_metadata or {})

    lines: list[tuple[str, str]] = []
    _title(lines, "SENTINEL AI INCIDENT REPORT")
    _paragraph(lines, "Generated", generated_at)

    _section(lines, "Incident Header")
    _kv(lines, "Incident ID", str(incident.id))
    _kv(lines, "Severity", incident.severity)
    _kv(lines, "Application", application_name or str(incident.application_id))
    _kv(lines, "Risk Score", str(incident.risk_score))
    _kv(lines, "Status", str(incident.status or "Unknown"))
    _kv(lines, "User", _first_available(metadata, "user", "user_identifier", "user_id") or "Not available: incident has no user field")
    _kv(lines, "Source IP", _first_available(metadata, "source_ip", "ip_address") or "Not available: incident has no source IP field")
    _kv(lines, "Generated Time", generated_at)

    _section(lines, "Executive Summary")
    _kv(lines, "Threat Type", _first_available(metadata, "threat_type", "classification", "event_type") or incident.title)
    _paragraph(lines, "Attack Sequence", _stringify(incident.attack_chain) if incident.attack_chain else "Not available: no attack chain recorded")
    _paragraph(lines, "Description", incident.description or "Not available: no AI summary recorded")

    _section(lines, "Correlated Security Telemetry")
    if events:
        for event in events:
            _kv(lines, "Event", f"{event.created_at or 'Unknown'} | {event.event_type}")
            _kv(lines, "Source IP", str(event.ip_address or "Not provided"))
            _paragraph(lines, "Metadata", _stringify(_redact_mapping(event.event_metadata or {})))
            _spacer(lines)
    else:
        _paragraph(lines, "Events", "Not available: no linked events for this incident")

    _section(lines, "Risk Breakdown")
    risk_factors = incident.risk_breakdown
    if risk_factors:
        _paragraph(lines, "Risk Factors", _stringify(_redact_mapping({"rules": risk_factors})))
    else:
        _kv(lines, "Incident Risk Score", str(incident.risk_score))
        _paragraph(lines, "Risk Factors", "Not available: no rules were recorded for this incident")

    _section(lines, "Multi-Agent AI Findings")
    if agent_outputs:
        for output in agent_outputs:
            _kv(lines, "Stage", output.stage)
            _kv(lines, "Stage status", output.status)
            if output.error:
                _paragraph(lines, "Stage error", output.error)
            if output.output:
                _paragraph(lines, "Finding", _stringify(_redact_mapping(output.output)))
    else:
        _paragraph(lines, "Agent Outputs", "Not available: incident has not been investigated yet")

    _section(lines, "Response Recommendations")
    if incident.recommendation:
        _paragraph(lines, "Recommendation", incident.recommendation)
    else:
        recommendation = _first_agent_recommendation(agent_outputs)
        _paragraph(lines, "Recommendation", recommendation or "Not available: no response recommendation recorded")

    return _render_pdf(lines)


def _first_agent_recommendation(agent_outputs: list[AgentOutput]) -> str | None:
    for output in agent_outputs:
        if output.stage == "response_recommendation" and output.status == "succeeded" and output.output:
            return _stringify(output.output.get("recommendations"))
    return None


def _redact_mapping(value: dict[str, Any]) -> dict[str, Any]:
    redacted: dict[str, Any] = {}
    for key, item in value.items():
        if any(part in key.lower() for part in SENSITIVE_KEY_PARTS):
            redacted[key] = "[REDACTED]"
        elif isinstance(item, dict):
            redacted[key] = _redact_mapping(item)
        elif isinstance(item, list):
            redacted[key] = [
                _redact_mapping(entry) if isinstance(entry, dict) else entry
                for entry in item
            ]
        else:
            redacted[key] = item
    return redacted


def _first_available(values: dict[str, Any], *keys: str) -> str | None:
    for key in keys:
        value = values.get(key)
        if value is not None and str(value).strip():
            return str(value)
    return None


def _section(lines: list[tuple[str, str]], title: str) -> None:
    lines.append(("section", title))


def _title(lines: list[tuple[str, str]], title: str) -> None:
    lines.append(("title", title))


def _kv(lines: list[tuple[str, str]], key: str, value: str) -> None:
    lines.append(("body", f"{key}: {value}"))


def _paragraph(lines: list[tuple[str, str]], key: str, value: str) -> None:
    lines.append(("body", f"{key}:"))
    for line in _stringify(value).splitlines() or [""]:
        lines.append(("mono", f"  {line}"))


def _spacer(lines: list[tuple[str, str]]) -> None:
    lines.append(("space", ""))


def _stringify(value: Any) -> str:
    if value is None:
        return "Not available"
    if isinstance(value, (str, int, float, bool)):
        return str(value)
    return json.dumps(value, indent=2, default=str, ensure_ascii=True)


def _render_pdf(lines: list[tuple[str, str]]) -> bytes:
    pages: list[list[str]] = [[]]
    current_y = 742

    def add_page() -> None:
        nonlocal current_y
        pages.append([])
        current_y = 742

    for kind, text_value in lines:
        if kind == "space":
            current_y -= 8
            continue

        if kind == "title":
            if current_y < 710:
                add_page()
            pages[-1].append(
                f"BT /F1 18 Tf 44 {current_y} Td ({_escape_pdf_text(text_value)}) Tj ET"
            )
            current_y -= 28
            continue

        if kind == "section":
            if current_y < 112:
                add_page()
            current_y -= 10
            pages[-1].append(
                f"BT /F1 13 Tf 44 {current_y} Td ({_escape_pdf_text(text_value.upper())}) Tj ET"
            )
            current_y -= 18
            continue

        font = "F2" if kind == "mono" else "F1"
        font_size = 8 if kind == "mono" else 10
        line_height = 11 if kind == "mono" else 14
        max_width = 86 if kind == "mono" else 92
        wrapped = wrap(text_value, width=max_width, replace_whitespace=False) or [""]
        for text_line in wrapped:
            if current_y < 72:
                add_page()
            pages[-1].append(
                f"BT /{font} {font_size} Tf 50 {current_y} Td ({_escape_pdf_text(text_line)}) Tj ET"
            )

            current_y -= line_height

    return _write_pdf(pages)


def _write_pdf(pages: list[list[str]]) -> bytes:
    objects: list[bytes] = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        f"<< /Type /Pages /Kids [{' '.join(f'{3 + i * 2} 0 R' for i in range(len(pages)))}] /Count {len(pages)} >>".encode(),
    ]

    for index, page in enumerate(pages):
        page_obj_id = 3 + index * 2
        content_obj_id = page_obj_id + 1
        stream = "\n".join(page).encode("latin-1", errors="replace")
        objects.append(
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> /F2 << /Type /Font /Subtype /Type1 /BaseFont /Courier >> >> >> /Contents {content_obj_id} 0 R >>".encode()
        )
        objects.append(
            b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream"
        )

    output = BytesIO()
    output.write(b"%PDF-1.4\n")
    offsets = [0]
    for obj_id, obj in enumerate(objects, start=1):
        offsets.append(output.tell())
        output.write(f"{obj_id} 0 obj\n".encode())
        output.write(obj)
        output.write(b"\nendobj\n")

    xref_offset = output.tell()
    output.write(f"xref\n0 {len(objects) + 1}\n".encode())
    output.write(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        output.write(f"{offset:010d} 00000 n \n".encode())
    output.write(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_offset}\n%%EOF\n".encode()
    )
    return output.getvalue()


def _escape_pdf_text(value: str) -> str:
    return value.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
