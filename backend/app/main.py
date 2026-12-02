from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import (CORS_ORIGINS, CORS_ORIGIN_REGEX, DATABASE_URL, IS_PRODUCTION, JWT_SECRET, PUBLIC_BASE_URL,
                     production_problems)
from .db import close_pool, open_pool
from .routers import assistant, auth, billing, dashboard, demo, equipments, preventive, public, requests, sites, users, work_orders


@asynccontextmanager
async def lifespan(_: FastAPI):
    open_pool()
    yield
    close_pool()


if IS_PRODUCTION:  # refuse de démarrer avec un réglage dangereux plutôt que de tourner en étant vulnérable
    _problems = production_problems(JWT_SECRET, PUBLIC_BASE_URL, DATABASE_URL)
    if _problems:
        raise RuntimeError("Configuration de production refusée :\n- " + "\n- ".join(_problems))

app = FastAPI(
    title="AMDEC API", version="0.1.0", lifespan=lifespan,
    # en production, pas de documentation interactive publique
    docs_url=None if IS_PRODUCTION else "/docs", redoc_url=None if IS_PRODUCTION else "/redoc",
    openapi_url=None if IS_PRODUCTION else "/openapi.json",
)
app.add_middleware(
    CORSMiddleware, allow_origins=CORS_ORIGINS, allow_origin_regex=CORS_ORIGIN_REGEX, allow_credentials=True,
    allow_methods=["*"], allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(sites.router)
app.include_router(equipments.router)
app.include_router(users.router)
app.include_router(requests.router)
app.include_router(work_orders.router)
app.include_router(preventive.router)
app.include_router(dashboard.router)
app.include_router(assistant.router)
app.include_router(billing.router)
app.include_router(demo.router)
app.include_router(public.router)


@app.get("/health", tags=["meta"])
def health():
    return {"status": "ok"}
