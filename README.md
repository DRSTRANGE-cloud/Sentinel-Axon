<div align="center">

# 🛡️ Sentinel-Axon AI

**Agentic threat investigation for modern security teams.**

Turn fragmented security telemetry into correlated, risk-scored, evidence-backed incidents — automatically.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
![Python](https://img.shields.io/badge/Python-3.x-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-Frontend-000000?logo=nextdotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-4169E1?logo=postgresql&logoColor=white)

[Overview](#overview) · [Features](#key-features) · [Architecture](#architecture) · [User Guide](#user-guide) · [Detection Rules](#detection-rules) · [Getting Started](#getting-started) · [API](#api-reference)

</div>

---

## Overview

Security teams don't struggle with a lack of alerts — they struggle with **noise**.

A failed login, an IP change, or an unusual data export may appear harmless in isolation. When these events occur together in a suspicious sequence, they may indicate brute force, credential stuffing, account takeover, or data exfiltration.

**Sentinel-Axon** is a Security Operations Center (SOC) platform that ingests application security telemetry, applies deterministic detection rules, correlates suspicious activity, calculates risk scores, and uses specialized AI agents to investigate incidents.

It helps analysts move from raw logs to structured security findings, evidence-backed explanations, and actionable response recommendations.

### What Sentinel-Axon does

1. Receives security events from external applications.
2. Normalizes and stores incoming telemetry.
3. Evaluates events against deterministic detection rules.
4. Correlates related activity into suspicious attack patterns.
5. Calculates risk scores and creates incidents when configured thresholds are reached.
6. Runs a multi-stage AI investigation on incidents.
7. Presents evidence, findings, risk breakdowns, and recommendations in a SOC dashboard.
8. Generates downloadable incident reports.

> Sentinel-Axon investigates telemetry sent to it. It does not independently scan, probe, or attack external systems.

---

## Screenshots

<div align="center">

| Overview | Incident Details |
|---|---|
| ![Sentinel Axon Overview](./Frontend/public/Docs/Screenshots/Image1.png) | ![Incident Investigation](./Frontend/public/Docs/Screenshots/Image2.png) |
| Workspace statistics, event activity, incident severity, and recent incidents. | Risk breakdown, attack timeline, event evidence, and AI investigation stages. |

| Event Logs | Detection Lab |
|---|---|
| ![Security Event Logs](./Frontend/public/Docs/Screenshots/Image3.png) | ![Detection Lab](./Frontend/public/Docs/Screenshots/Image4.png) |
| Searchable telemetry stream with filters and event details. | Rule configuration, controlled scenarios, baseline comparison, and detection metrics. |

</div>

---

## Key Features

| Feature | Description |
|---|---|
| Real-Time Event Ingestion | Receives application telemetry through a protected REST API. |
| Deterministic Threat Detection | Evaluates security events using explicit rules and configurable risk values. |
| Threat Correlation | Identifies suspicious sequences across multiple events and time windows. |
| Risk Scoring | Calculates reproducible risk scores independently of AI-generated analysis. |
| Incident Management | Stores incident severity, risk score, evidence, and investigation status. |
| Multi-Agent AI Investigation | Uses three specialized stages to analyze logs, investigate threats, and recommend responses. |
| Evidence Inspection | Connects incident conclusions to the events that triggered detection. |
| Response Recommendations | Provides analyst-oriented remediation suggestions without pretending actions were executed. |
| PDF Incident Reports | Generates structured reports from persisted incident and investigation data. |
| Sensitive Data Redaction | Redacts sensitive fields such as passwords, tokens, and API keys from report output. |
| Detection Lab | A read-only sandbox for testing rule configurations against controlled scenarios. |
| Detection Lab Tour | Guides new users through the sandbox interface and explains its major sections. |
| SOC Dashboard | Displays workspace statistics, incidents, event logs, applications, and investigation details. |

---

## Architecture

Sentinel-Axon uses a **hybrid deterministic + AI architecture**.

The deterministic layer decides what was detected and how risky it is. AI agents explain the evidence, investigate the likely threat, and suggest possible responses.

The AI layer does not override deterministic risk scores, create or resolve incidents independently, or execute response actions.

```mermaid
flowchart TD
    A["Handmade Haven / External Application"] -->|"Security Telemetry"| B["FastAPI Event Ingestion"]
    B --> C["Event Validation & Normalization"]
    C --> D["PostgreSQL Event Storage"]
    D --> E["Deterministic Detection Rules"]
    E --> F["Threat Correlation & Risk Scoring"]
    F --> G{"Incident Threshold Reached?"}
    G -->|"No"| H["Stored Event / Normal Activity"]
    G -->|"Yes"| I["Incident Creation or Update"]
    I --> J["AI Investigation Pipeline"]

    subgraph AI["Three-Stage AI Investigation"]
        J --> K["Log Analysis Agent"]
        K --> L["Threat Investigation Agent"]
        L --> M["Response Recommendation Agent"]
    end

    M --> N["Validated Agent Outputs"]
    N --> O["Incident Summary & Report"]
    I --> P["Next.js SOC Dashboard"]
    N --> P
    P --> Q["Overview / Incidents / Logs / Applications"]
    P --> R["Detection Lab"]
```

### Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS v4 |
| Backend | Python, FastAPI, Pydantic Settings, SQLAlchemy, Alembic |
| Database | PostgreSQL on Neon |
| AI Provider | Groq Python SDK |
| AI Pipeline | Three-stage incident investigation with structured validation |
| Testing | pytest, httpx, frontend TypeScript, ESLint, Next.js build |

### Core Data Model

| Entity | Purpose |
|---|---|
| Events | Stores raw security activity, event type, user, IP, metadata, and risk points. |
| Incidents | Stores correlated suspicious activity, risk score, severity, and status. |
| Incident Events | Links incidents to the events that contributed to them. |
| Agent Outputs | Persists validated AI findings and recommendations for each investigation stage. |
| Applications | Represents external systems authorized to submit telemetry. |
| Workspaces | Groups applications and security activity under a logical organization. |

---

## User Guide

This section explains how to use Sentinel-Axon with the integrated **Handmade Haven** application.

### 1. Handmade Haven → Sentinel-Axon

Handmade Haven is an example e-commerce application that emits security and business telemetry when users interact with it.

The integration follows this workflow:

```mermaid
flowchart LR
    A["User Action in Handmade Haven"] --> B["Handmade Haven Backend"]
    B --> C["Sentinel Telemetry Client"]
    C --> D["Sentinel Events API"]
    D --> E["Event Validation & Storage"]
    E --> F["Detection Rules & Risk Scoring"]
    F --> G{"Suspicious Activity?"}
    G -->|"No"| H["Event in Logs"]
    G -->|"Yes"| I["Incident in Dashboard"]
    I --> J["AI Investigation"]
```

Handmade Haven sends events to Sentinel-Axon through the event ingestion API. Sentinel validates and stores the event, evaluates its detection rules, and updates the risk state.

The dashboard then exposes the activity through **Logs**, **Incidents**, and **Overview**.

### 2. Generate security activity

Use Handmade Haven to generate normal and suspicious activity.

| Handmade Haven Action | Sentinel Event | Security Meaning |
|---|---|---|
| Successful login | `LOGIN_SUCCESS` | Authentication succeeded; useful as evidence or context. |
| Failed login | `LOGIN_FAILED` | Possible password guessing or unauthorized access attempt. |
| Logout | `LOGOUT` | Session termination; useful for tracking user activity. |
| Profile or account update | `PROFILE_UPDATE` | Account information changed. |
| Credential or password change | `CREDENTIALS_CHANGED` / configured credential-change event | May indicate legitimate recovery or suspicious account modification. |
| Role or permission change | `ROLE_CHANGE` | Privilege modification; potentially high impact. |
| Administrative operation | `ADMIN_ACTION` | Privileged activity requiring audit visibility. |
| Unauthorized operation | `AUTHZ_DENIED` | A user attempted an action they were not allowed to perform. |
| Data export | `DATA_EXPORT` | Potential bulk data access or exfiltration activity. |
| Order creation | `ORDER_PLACED` | E-commerce activity and transaction context. |
| Payment completion | `PAYMENT_SUCCESS` | Transaction status and financial activity. |
| Order delivery | `ORDER_DELIVERED` | Order lifecycle event. |
| Rate-limited request | `RATE_LIMITED` | Request volume exceeded an application limit. |
| Review creation | `REVIEW_CREATED` | User-generated content activity. |
| Contact submission | `CONTACT_SUBMITTED` | User communication activity. |

The precise event name depends on the telemetry contract implemented by the external application. Sentinel-Axon evaluates the event types and metadata it receives.

### 3. Understand how events become incidents

An individual event may appear in the Logs page without creating an incident.

For example:

- One failed login is a low-risk signal.
- Several failed logins may contribute to a brute-force detection.
- Failed logins followed by a successful login may indicate a possible account takeover.
- A suspicious login followed by a role change or bulk data export may represent a more serious attack chain.

Sentinel-Axon evaluates event-level and windowed detection rules, then calculates the resulting risk.

**Incident creation depends on the configured detection logic and incident threshold.** In the current configuration, the incident threshold is 40 points. An event or correlated sequence must meet the applicable detection conditions before it contributes to incident creation or updates.

The final risk score and severity are determined by the backend, not by AI-generated text.

### 4. Explore the dashboard

#### Overview

The Overview page provides a quick operational summary:

- Total events and recent activity
- Open incident count
- Peak risk score
- Active applications
- Event activity over time
- Incidents grouped by severity
- Recent incidents

Use this page to understand the current security state of the workspace.

#### Incidents

The Incidents page contains detected security activity.

Open an incident to inspect:

- Risk score and severity
- Incident status
- Risk breakdown by fired rules
- Attack timeline
- Related events and metadata
- AI investigation stages
- Generated incident report

Every incident should be traceable to its underlying telemetry.

#### Logs

The Logs page is the event-level view of the system.

Use it to:

- Search for users, event types, IP addresses, or details
- Filter by severity or level
- Filter by application
- Filter by event type
- Filter by user
- Inspect individual event details
- Copy logs or JSON for further analysis

Logs help analysts understand what happened before and after a detected incident.

#### Detection Lab

Detection Lab is a **read-only rule tuning and evaluation sandbox**.

It allows users to experiment with detection logic without modifying production behavior.

Its main capabilities include:

- Reviewing single-event and windowed detection rules
- Adjusting experimental risk values and thresholds
- Disabling individual rules for comparison
- Running controlled attack and normal-activity scenarios
- Comparing deployed rule behavior against sandbox settings
- Inspecting scenario event timelines and fired rules
- Measuring detection recall, precision, missed attacks, and false alarms
- Resetting experimental configuration to defaults

The Detection Lab tour highlights important interface sections and explains how to run an evaluation.

> Detection Lab evaluations are simulations against controlled scenarios. They do not alter production events, incidents, or deployed rule behavior.

---

## Detection Rules

Sentinel-Axon uses deterministic rules to identify suspicious activity.

The following rule names and default point values represent the current Detection Lab rule library. The actual production behavior is determined by the deployed backend configuration.

### Single-Event Rules

| Rule | Detection | Default Points |
|---|---|---:|
| S1 | Failed login | 3 |
| S2 | Rate limit hit | 10 |
| S3 | Authorization denied | 8 |
| S4 | Ownership denied | 15 |
| S5 | Credentials changed | 10 |
| S6 | Role change | 40 |
| S7 | Admin deletion | 15 |
| S8 | Bulk data read | 10 |
| S9 | Order total tampering | 40 |

### Windowed Rules

Windowed rules identify patterns across multiple events rather than relying on one event in isolation.

| Rule | Detection | Default Points |
|---|---|---:|
| W1 | Brute force | 25 |
| W2 | Credential stuffing | 35 |
| W3 | Successful login after failures | 30 |

Windowed rules also use configured time-window, minimum-event, and hit-count conditions.

### Example Attack Scenarios

Detection Lab includes controlled scenarios such as:

| Scenario | Expected Interpretation |
|---|---|
| Brute force | Repeated authentication failures; suspicious login activity is detected. |
| Credential stuffing | Repeated attempts using potentially compromised credentials. |
| Account takeover | Suspicious authentication followed by successful access. |
| Takeover with escalation | Account compromise followed by privilege escalation. |
| COD fraud after takeover | Account takeover combined with suspicious cash-on-delivery activity. |
| Order enumeration | Repeated access to order information. |
| Price tampering | Suspicious manipulation of order pricing. |
| Slow brute force | Low-frequency authentication attempts that may evade threshold-based detection. |
| Normal shopper | Legitimate activity that should remain quiet. |
| Forgotten password | Normal account-recovery behavior that should not automatically be treated as an attack. |

The lab compares the deployed rule library with the experimental configuration to show whether tuning improves detection or creates additional false alarms.

### Understanding Detection Metrics

| Metric | Meaning |
|---|---|
| Detected / Recall | How many attack scenarios were successfully detected. |
| Precision | How many flagged scenarios were actual attacks. |
| Missed | Attack scenarios that did not trigger detection. |
| False Alarms | Normal scenarios incorrectly flagged as suspicious. |

A good detection configuration should catch meaningful attacks while minimizing false alarms.

---

## AI Investigation

The deterministic detection engine identifies suspicious activity and creates incidents. The AI investigation pipeline then explains what the evidence may indicate.

The pipeline uses three specialized stages.

| Stage | Agent | Responsibility |
|---|---|---|
| Stage A | Log Analysis | Interprets incident telemetry and extracts suspicious signals and anomalies. |
| Stage B | Threat Investigation | Explains the likely threat, attack pattern, and supporting evidence. |
| Stage C | Response Recommendation | Suggests practical analyst actions based on the investigation. |

### Investigation Workflow

1. The analyst opens an incident and starts an investigation.
2. Stage A analyzes the incident's linked events.
3. Stage A output is validated against a strict Pydantic schema.
4. Stage B receives validated findings and investigates the threat.
5. Stage C generates response recommendations.
6. Validated stage outputs are persisted.
7. The dashboard displays investigation status, results, and timing.
8. A PDF report can be generated from persisted incident and investigation data.

Each stage stops on failure instead of passing invalid data to the next stage. The pipeline supports retrying from a failed stage and reusing previously successful stages when the incident evidence has not changed.

### AI Safety and Validation

The AI pipeline includes:

- Strict structured-output validation
- A repair attempt for malformed output
- Event ID validation against incident evidence
- Detection rule ID validation
- MITRE ATT&CK technique validation
- Stage-level persistence and status tracking
- Provider failure diagnostics
- No AI authority to create, remove, resolve, or rescore incidents

**Recommendations are not executed actions.**

Response recommendations always remain unexecuted unless a separate backend-controlled response mechanism explicitly confirms execution.

### Incident Reports

Sentinel-Axon generates PDF reports using persisted incident data and investigation outputs.

Reports include the incident context, risk and evidence details, and available investigation results. Report generation does not require redundant AI calls.

The report uses the latest investigation run so that older failed stages are not incorrectly presented as the current investigation result.

---

## API Reference

All backend API endpoints use the `/v1` prefix.

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| GET | `/v1/health` | Public | Backend health status |
| POST | `/v1/events` | Ingestion bearer | Store and score an event |
| GET | `/v1/events` | Analyst bearer | Read filtered, paginated event records |
| GET | `/v1/auth/check` | Analyst bearer | Validate analyst access |
| POST | `/v1/workspaces` | Admin token | Create a workspace |
| GET | `/v1/workspaces` | Analyst bearer | List workspaces |
| POST | `/v1/workspaces/{id}/applications` | Admin token | Create an application and issue its key |
| POST | `/v1/applications` | Admin token | Legacy application onboarding route |
| GET | `/v1/applications` | Analyst bearer | List applications |
| GET | `/v1/applications/{id}` | Analyst bearer | Read application details |
| POST | `/v1/applications/{id}/rotate-key` | Admin token | Rotate an application key |
| POST | `/v1/applications/{id}/revoke-key` | Admin token | Revoke an application key |
| POST | `/v1/incidents` | Admin token | Create a manual incident |
| GET | `/v1/incidents` | Analyst bearer | List incidents |
| GET | `/v1/incidents/{id}` | Analyst bearer | Read incident details and linked events |
| PATCH | `/v1/incidents/{id}` | Analyst bearer | Update incident status |
| POST | `/v1/incidents/{id}/report` | Analyst bearer | Generate an incident PDF |
| POST | `/v1/incidents/{id}/investigate` | Analyst bearer | Start or reuse AI investigation |
| GET | `/v1/incidents/{id}/investigation` | Analyst bearer | Read investigation stages and results |
| GET | `/v1/stats/overview` | Analyst bearer | Read workspace statistics |

Detection Lab endpoints are part of the lab implementation; consult the backend route definitions for the exact current paths and request schemas.

### Authentication

- Event ingestion requires an application-specific bearer key.
- Analyst read operations and reports require the analyst bearer token.
- Workspace and application administration require the admin token.
- Application keys are returned during creation or rotation and are not exposed in normal application listings.
- The frontend uses a protected server-side proxy; backend secrets must remain server-only.

---

## Getting Started

### Prerequisites

- Python 3.x
- Node.js and npm
- PostgreSQL database
- Groq API key for AI investigation
- Git

### Backend

```powershell
cd Backend

python -m venv venv
.\venv\Scripts\Activate.ps1

python -m pip install -r requirements.txt

Copy-Item .env.example .env
```

Configure the backend environment:

```env
DATABASE_URL=your_disposable_postgresql_database_url
ADMIN_API_TOKEN=your_admin_secret
ANALYST_API_TOKEN=your_analyst_secret
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=openai/gpt-oss-20b
GROQ_TIMEOUT_SECONDS=your_configured_timeout
```

Use independent secrets for admin and analyst access.

Before applying migrations, ensure `DATABASE_URL` points to the intended database. For a new disposable database:

```powershell
python -m alembic upgrade head
```

For an existing schema, inspect it read-only and follow `Backend/docs/migrations.md` before applying migrations. Do not stamp or migrate production using a local development procedure.

Start the backend:

```powershell
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### Frontend

```powershell
cd Frontend

npm install
npm run dev
```

Configure the server-only backend connection and dashboard authentication.

```env
BACKEND_URL=http://127.0.0.1:8000
DASHBOARD_AUTH=on
ANALYST_API_TOKEN=your_analyst_secret
```

When `DASHBOARD_AUTH=on`, analysts authenticate through `/login`. The server validates the token and stores access in a secure, HTTP-only cookie.

When `DASHBOARD_AUTH=off`, the server proxy uses the configured analyst token for backend requests. Configure the token before starting the dashboard.

The browser never receives the backend analyst token directly.

### Handmade Haven Integration

To send telemetry from Handmade Haven:

1. Configure Sentinel-Axon as the telemetry destination.
2. Enable the Sentinel integration in Handmade Haven.
3. Configure the Sentinel application ID and ingestion key.
4. Start the Sentinel backend.
5. Start Handmade Haven.
6. Perform login, logout, failed authentication, role changes, order activity, and other supported actions.
7. Open Sentinel-Axon Logs and verify that the events are received.
8. Inspect incidents to verify whether the generated activity triggered the expected rules.

The integration is fire-and-forget so telemetry delivery does not block normal application operations. Delivery errors should be inspected in the source application's backend logs.

---

## Testing

Backend tests:

```powershell
cd Backend
python -m pytest
```

Frontend type checking:

```powershell
cd Frontend
npx tsc --noEmit
```

Frontend linting:

```powershell
npm run lint
```

Frontend production build:

```powershell
npm run build
```

Test the event ingestion, detection rules, incident creation, AI stage validation, retries, report generation, and frontend navigation before deploying changes.

---

## Design Principles

- **Evidence first** — conclusions must trace back to observable telemetry.
- **Deterministic risk** — security scoring is reproducible and backend-controlled.
- **Specialized AI** — purpose-built investigation stages instead of one general prompt.
- **Strict validation** — malformed AI output cannot silently pass through the pipeline.
- **No fabricated execution** — recommendations are never presented as completed actions without backend proof.
- **Analyst-centric** — focus on meaningful incidents and investigation context, not raw alert volume.
- **Safe experimentation** — Detection Lab changes remain isolated from production detection behavior.
- **Separation of concerns** — telemetry ingestion, detection, investigation, reporting, and UI are independent layers.

---

## License

Licensed under the [MIT License](LICENSE).

<div align="center">

**Sentinel-Axon** — from fragmented telemetry to explained, actionable incidents.

[Repository](https://github.com/DRSTRANGE-cloud/Sentinel-Axon) · [Production Dashboard](https://sentinel-axon.vercel.app/) · [Backend API](https://sentinel-axon.onrender.com/)

</div>