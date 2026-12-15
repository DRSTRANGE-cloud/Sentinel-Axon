from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.api.routes.events import router as events_router
from app.api.routes.applications import router as applications_router
from app.api.routes.incidents import router as incidents_router
from app.api.routes.investigations import router as investigations_router
from app.api.routes.workspaces import router as workspaces_router
from app.api.routes.stats import router as stats_router
from app.api.routes.auth import router as auth_router

app = FastAPI(
    title="Sentinel AI Backend",
    description="AI-powered cybersecurity monitoring backend",
    version="1.0.0",
)

settings = get_settings()

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=r"https://sentinel-axon-[a-z0-9-]+-drstrange-clouds-projects\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(applications_router)
app.include_router(events_router)
app.include_router(incidents_router)
app.include_router(investigations_router)
app.include_router(workspaces_router)
app.include_router(stats_router)
app.include_router(auth_router)

@app.get("/v1/health")
def health_check():
    return {
        "status": "ok",
        "service": "sentinel-ai-backend",
    }
