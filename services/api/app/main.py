from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, status
from sqlalchemy import text
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from app.config import settings
from app.database import engine, Base
from app.core.exceptions import KrishiLinkException
from app.routers.auth import legacy_auth_router
from app.routers import (
    auth_router, catalog_router, farmers_router,
    buyers_router, orders_router, hubs_router, admin_router,
    driver_router, directory_router, transfers_router, events_router
)
from app.routers.ml_proxy import router as ml_proxy_router
from app.website import Website


@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.DATABASE_URL.startswith("sqlite"):
        Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="KrishiLink Farm-to-Bulk-Buyer Logistics Platform API (Bengaluru & Surrounding Villages)",
    # The full list of addresses is for developers only
    docs_url="/docs" if settings.is_development else None,
    redoc_url=None,
    openapi_url="/openapi.json" if settings.is_development else None,
    lifespan=lifespan
)

# CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Standard Error Envelopes conforming to 05_API_SPEC.md
@app.exception_handler(KrishiLinkException)
async def krishilink_exception_handler(request: Request, exc: KrishiLinkException):
    return JSONResponse(
        status_code=exc.status_code,
        content=exc.detail,
        headers=exc.headers
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    errors = [
        {"loc": error["loc"], "msg": error["msg"], "type": error["type"]}
        for error in exc.errors()
    ]
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "The request payload failed schema validation",
                "details": {"errors": errors}
            }
        }
    )


# Include Routers with /api/v1 prefix
app.include_router(auth_router, prefix=settings.API_V1_PREFIX)
app.include_router(catalog_router, prefix=settings.API_V1_PREFIX)
app.include_router(farmers_router, prefix=settings.API_V1_PREFIX)
app.include_router(buyers_router, prefix=settings.API_V1_PREFIX)
app.include_router(orders_router, prefix=settings.API_V1_PREFIX)
app.include_router(hubs_router, prefix=settings.API_V1_PREFIX)
app.include_router(admin_router, prefix=settings.API_V1_PREFIX)
app.include_router(driver_router, prefix=settings.API_V1_PREFIX)
app.include_router(transfers_router, prefix=settings.API_V1_PREFIX)
app.include_router(events_router, prefix=settings.API_V1_PREFIX)
app.include_router(ml_proxy_router, prefix=settings.API_V1_PREFIX)
app.include_router(directory_router, prefix=settings.API_V1_PREFIX)
app.include_router(legacy_auth_router)


@app.get("/api/v1/health", tags=["Health"])
@app.get("/health", tags=["Health"])
def health_check():
    db_ok = True
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:
        db_ok = False
    payload = {
        "status": "healthy" if db_ok else "degraded",
        "database": "connected" if db_ok else "unreachable",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "environment": settings.ENVIRONMENT,
    }
    if not db_ok:
        return JSONResponse(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, content=payload)
    return payload


if settings.WEB_DIR:  # last, so every API address comes first
    app.add_middleware(GZipMiddleware, compresslevel=5)
    app.mount("/", Website(directory=settings.WEB_DIR), name="website")
