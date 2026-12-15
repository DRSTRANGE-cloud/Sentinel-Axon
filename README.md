<div align="center">

# 🛡️ Sentinel-Axon AI

**Agentic threat investigation for modern security teams.**

Turn fragmented security telemetry into correlated, risk-scored, evidence-backed incidents — automatically.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
![Python](https://img.shields.io/badge/Python-3.x-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-Frontend-000000?logo=nextdotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-4169E1?logo=postgresql&logoColor=white)

[Overview](#overview) · [Features](#-key-features) · [Architecture](#-architecture) · [Getting Started](#-getting-started) · [API](#-api-reference)

</div>

---

## Overview

Security teams don't struggle with a lack of alerts — they struggle with **noise**. A failed login, an IP change, and a new device look harmless in isolation. Together, in sequence, they're an account takeover in progress.

**Sentinel-Axon** is a SOC (Security Operations Center) platform that ingests raw security events, correlates them into attack chains, scores them deterministically, and hands them to a team of specialized AI agents for investigation — producing a fully-evidenced incident an analyst can act on in seconds, not hours.

> An external application (an e-commerce platform, a SaaS product, an internal auth service) streams telemetry to Sentinel-Axon through a simple events API. Sentinel-Axon does not scan or probe systems on its own — it investigates what it's told.

---

## 📸 Screenshots

<div align="center">

| Command HUD | Investigation Cockpit |
|---|---|
| ![Command HUD — global threat level and anomaly feed](./Frontend/public/Docs/Screenshots/Image1.png) | ![Investigation Cockpit — threat correlation graph](./Frontend/public/Docs/Screenshots/Image2.png) |
| Global threat level, live anomaly cards, and a *simulated* agent-activity stream (clearly labeled as such in-app). | Correlation graph linking compromised nodes, with a queued automated-response workflow alongside it. |

| Event Logs | Forensic Deep-Dive |
|---|---|
| ![Event Logs — live telemetry stream](./Frontend/public/Docs/Screenshots/Image3.png) | ![Forensic Deep-Dive — raw event payload](./Frontend/public/Docs/Screenshots/Image4.png) |
| Searchable, paginated event stream pulled live from `/v1/events`, filterable by level, application, and event type. | Full forensic breakdown of a single event — source/destination, raw JSON payload, and related artifacts. |

| Response & Incident Analysis |
|---|
| ![Response — AI incident analysis](./Frontend/public/Docs/Screenshots/Image5.png) |
| Backend-classified severity and risk score, AI-generated summary, evidence trail, and report export — with execution status shown honestly as *Not Executed* until the backend confirms otherwise. |

</div>

---

## ✨ Key Features

| | Feature | Description |
|---|---|---|
| 📡 | **Real-Time Event Ingestion** | Captures authentication and application telemetry — failed logins, IP changes, new devices, and more — as it happens. |
| 🔗 | **Threat Correlation** | Links related events across time into a single, coherent attack chain instead of isolated alerts. |
| 📊 | **Deterministic Risk Scoring** | Computes a transparent, reproducible risk score from defined security factors — never a black box. |
| 🤖 | **Multi-Agent AI Investigation** | Three specialized agents handle log analysis, threat investigation, and response recommendations. |
| 🚨 | **Incident Management** | Persists attack type, severity, risk score, evidence, and status for every investigated incident. |
| 🔬 | **Evidence Inspection** | Every conclusion traces back to the raw telemetry that produced it. |
| 💡 | **Response Recommendations** | AI-suggested actions, always labeled as recommendations unless backend-confirmed as executed. |
| 📄 | **On-Demand Incident Reports** | Generates structured reports from existing incident data — no redundant AI calls. |
| 🔐 | **Sensitive Data Redaction** | Automatically strips `password`, `token`, `api_key`, and similar fields from reports and output. |

---

## 🏗️ Architecture

Sentinel-Axon runs on a **hybrid deterministic + AI pipeline**: measurable security logic decides *what happened and how risky it is*; AI agents decide *what it means and what to do about it*. The deterministic layer stays authoritative — AI never overrides it.

```mermaid
flowchart TD
    A["🌐 External Application"] -->|Security Events| B["⚙️ FastAPI Backend"]
    B --> C["Event Ingestion & Normalization"]
    C --> D["Deterministic Threat Detection"]
    D --> E["Event Correlation & Attack Chain"]
    E --> F["Risk Scoring Engine"]
    F --> G{"Suspicious Pattern?"}
    G -- No --> P[("Stored as Event")]
    G -- Yes --> H["🤖 Multi-Agent AI Investigation"]

    subgraph Agents["AI Investigation Layer"]
        H1["Log Analysis Agent"]
        H2["Threat Investigation Agent"]
        H3["Response Recommendation Agent"]
    end

    H --> H1 --> H2 --> H3
    H3 --> I["🚨 Incident Created"]
    I --> DB[("PostgreSQL · Neon")]
    I --> UI["🖥️ SOC Dashboard (Next.js)"]
    UI --> R["📄 Incident Report"]
```

**Deterministic layer** — event persistence, threat detection, correlation, risk scoring, evidence and incident storage.
**AI layer** — log interpretation, threat investigation, incident explanation, response recommendations.

### Core Data Model

| Entity | Answers | Contains |
|---|---|---|
| **Events** | What happened? | Event type, IP, user, device, location, risk points, metadata |
| **Agent Outputs** | What did the AI conclude? | Findings, reasoning, recommendations per agent |
| **Incidents** | What's the security conclusion? | Severity, risk score, attack chain, evidence, AI summary, status |
| **Incident Events** | How does it all connect? | The mapping between an incident and its contributing events |

### Multi-Agent Investigation

| Agent | Role |
|---|---|
| 📝 **Log Analysis** | Interprets raw telemetry and flags meaningful signals |
| 🔍 **Threat Investigation** | Correlates activity and explains why it's suspicious |
| 🛠️ **Response Recommendation** | Proposes next actions — analyst-approved, never auto-executed |

> **Recommendation ≠ Executed Action.** A response is only shown as *executed* when the backend confirms it happened.

---

## 📊 Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS v4 |
| Backend | Python, FastAPI, Pydantic Settings, SQLAlchemy, Alembic |
| Database | PostgreSQL on Neon |
| AI SDK | Groq Python SDK (three-stage incident investigation) |
| Tests | pytest and httpx |

## 🚀 Getting Started

### Backend

```powershell
cd Backend
python -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
# Set DATABASE_URL to a disposable database before migration work.
python -m alembic upgrade head
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

For an existing schema, inspect it read-only and follow `Backend/docs/migrations.md` to stamp the baseline before upgrading. Do not stamp or migrate production from this procedure.

Set `ADMIN_API_TOKEN` and `ANALYST_API_TOKEN` to independent secrets. The application ingestion key is sent as `Authorization: Bearer <key>`; admin actions use `X-Admin-Token`.

### Frontend

```powershell
cd Frontend
npm install
npm run dev
```

Set `BACKEND_URL` on the server when using the protected backend proxy.

The dashboard reads server-only `DASHBOARD_AUTH` (`on` by default, or `off`). In `on` mode, enter the shared `ANALYST_API_TOKEN` at `/login`; Next.js checks it against `/v1/auth/check` and stores it in a secure, httpOnly cookie for 30 days. In `off` mode, the server proxy uses `ANALYST_API_TOKEN` on every backend request and the header shows “Open access”; configure that token before starting the dashboard. The browser never receives the backend token. The same method and path allowlist excludes administrative and ingestion routes in both modes. Set `BACKEND_URL` as a server-only variable. This is one shared analyst key, not per-user accounts. Dashboard routes are Overview (`/`), Incidents (`/incidents` and `/incidents/{id}`), Logs (`/logs`), Forensics (`/forensics`), and Applications (`/applications`). Add navigation entries in `Frontend/lib/nav.ts` only when their API works. See `docs/RUNBOOK.md` for local and deployment configuration.

## 🔌 API Reference

All API endpoints use the `/v1` prefix. `GET /v1/health` is public. Event ingestion requires an application key; reads and reports require the analyst bearer token; workspace/application administration and manual incident creation require the admin token.

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| GET | `/v1/health` | Public | Health status |
| POST | `/v1/events` | Ingestion bearer | Store and score an event; returns 201 |
| GET | `/v1/events` | Analyst bearer | Filtered, paginated event records |
| GET | `/v1/auth/check` | Analyst bearer | Validate analyst access |
| POST | `/v1/workspaces` | Admin token | Create a workspace |
| GET | `/v1/workspaces` | Analyst bearer | List workspaces, including synthetic flag |
| POST | `/v1/workspaces/{id}/applications` | Admin token | Create application and return its key once |
| POST | `/v1/applications` | Admin token | Legacy application onboarding route |
| GET | `/v1/applications` and `/{id}` | Analyst bearer | Read applications without key material |
| POST | `/v1/applications/{id}/rotate-key` | Admin token | Rotate and return the new key once |
| POST | `/v1/applications/{id}/revoke-key` | Admin token | Revoke an application key |
| POST | `/v1/incidents` | Admin token | Create a manual incident |
| GET | `/v1/incidents` and `/{id}` | Analyst bearer | List incidents or read an incident with linked events |
| PATCH | `/v1/incidents/{id}` | Analyst bearer | Update incident status |
| POST | `/v1/incidents/{id}/report` | Analyst bearer | Generate a PDF report |
| GET | `/v1/stats/overview` | Analyst bearer | Real event and incident aggregates |
| POST | `/v1/incidents/{id}/investigate` | Analyst bearer | Start or reuse a three-stage AI investigation |
| GET | `/v1/incidents/{id}/investigation` | Analyst bearer | Read stage status, validated results, cost and timing |

### AI investigation

The deterministic rules engine creates and scores incidents. The Groq pipeline only explains the incident and recommends actions; it cannot create, remove, resolve, or rescore incidents. It stores one `agent_outputs` row per stage and stops on the first failure. Every stage uses a strict Pydantic schema, one repair attempt, and checks event IDs, rule IDs, and MITRE technique candidates against incident evidence. Recommendations always have `executed: false`. Configure `GROQ_API_KEY`, `GROQ_MODEL`, and `GROQ_TIMEOUT_SECONDS`; provider failures are saved as failed stages. The legacy `POST /v1/agent/analyze` endpoint has been removed.

## 🎯 Design Principles

- **Evidence first** — every conclusion traces back to observable telemetry.
- **Deterministic risk** — scoring is reproducible, not solely LLM-derived.
- **Specialized AI** — investigation is split across purpose-built agents, not one general prompt.
- **No fabricated execution** — recommendations are never shown as completed actions without backend proof.
- **Analyst-centric** — the interface prioritizes investigation context over raw alert volume.

---

## 📄 License

Licensed under the [MIT License](LICENSE).

<div align="center">

**Sentinel-Axon** — from fragmented telemetry to explained, actionable incidents.

[Repository](https://github.com/DRSTRANGE-cloud/Sentinel-Axon) -
[Production](https://sentinel-axon.vercel.app)

</div>
