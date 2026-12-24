import logging
import os
import httpx
from fastapi import APIRouter, Depends, HTTPException, Request

from app.core.dependencies import require_roles
from app.models.enums import UserRole

logger = logging.getLogger("krishilink.ml_proxy")

# Forecasts and route planning are for the operations team only.
router = APIRouter(tags=["ML & Routing"], dependencies=[Depends(require_roles(UserRole.ADMIN, UserRole.HUB_STAFF))])
_admin_only = [Depends(require_roles(UserRole.ADMIN))]

ML_SERVICE_URL = os.getenv("ML_SERVICE_URL", "http://127.0.0.1:8001")


async def _proxy_to_ml(request: Request, target_path: str, timeout: float = 30.0):
    url = f"{ML_SERVICE_URL}{target_path}"
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            if request.method == "GET":
                resp = await client.get(url, params=dict(request.query_params))
            else:
                body = await request.body()
                resp = await client.post(
                    url,
                    params=dict(request.query_params),
                    content=body,
                    headers={"Content-Type": "application/json"},
                )
            if resp.status_code >= 400:
                raise HTTPException(status_code=resp.status_code, detail=resp.text)
            return resp.json()
    except httpx.RequestError as exc:
        logger.warning("ML service unreachable at %s: %s", ML_SERVICE_URL, exc)
        raise HTTPException(
            status_code=503,
            detail="The forecasting and routing service is not running",
        ) from exc


@router.get("/pricing/bands")
async def proxy_pricing_bands(request: Request):
    return await _proxy_to_ml(request, "/api/v1/pricing/bands")


@router.get("/demand/dashboard")
async def proxy_demand_dashboard(request: Request):
    return await _proxy_to_ml(request, "/api/v1/demand/dashboard")


@router.post("/ml/refresh", dependencies=_admin_only)
async def proxy_ml_refresh(request: Request):
    return await _proxy_to_ml(request, "/api/v1/ml/refresh", timeout=180.0)


@router.post("/ml/eta/predict")
async def proxy_ml_eta_predict(request: Request):
    return await _proxy_to_ml(request, "/api/v1/ml/eta/predict")


@router.post("/ml/eta/matrix")
async def proxy_ml_eta_matrix(request: Request):
    return await _proxy_to_ml(request, "/api/v1/ml/eta/matrix")


@router.get("/ml/eta/profile")
async def proxy_ml_eta_profile(request: Request):
    return await _proxy_to_ml(request, "/api/v1/ml/eta/profile")


@router.post("/routing/optimize", dependencies=_admin_only)
async def proxy_routing_optimize(request: Request):
    return await _proxy_to_ml(request, "/api/v1/routing/optimize")
