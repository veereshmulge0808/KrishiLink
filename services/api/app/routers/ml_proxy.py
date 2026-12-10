import os
import httpx
from fastapi import APIRouter, HTTPException, Request

router = APIRouter(tags=["ML & Routing"])

ML_SERVICE_URL = os.getenv("ML_SERVICE_URL", "http://127.0.0.1:8001")


async def _proxy_to_ml(request: Request, target_path: str):
    url = f"{ML_SERVICE_URL}{target_path}"
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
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
        raise HTTPException(
            status_code=503,
            detail=f"ML & Routing worker unavailable at {ML_SERVICE_URL}: {exc}",
        )


@router.get("/pricing/bands")
async def proxy_pricing_bands(request: Request):
    return await _proxy_to_ml(request, "/api/v1/pricing/bands")


@router.get("/demand/dashboard")
async def proxy_demand_dashboard(request: Request):
    return await _proxy_to_ml(request, "/api/v1/demand/dashboard")


@router.post("/ml/refresh")
async def proxy_ml_refresh(request: Request):
    return await _proxy_to_ml(request, "/api/v1/ml/refresh")


@router.post("/ml/eta/predict")
async def proxy_ml_eta_predict(request: Request):
    return await _proxy_to_ml(request, "/api/v1/ml/eta/predict")


@router.post("/ml/eta/matrix")
async def proxy_ml_eta_matrix(request: Request):
    return await _proxy_to_ml(request, "/api/v1/ml/eta/matrix")


@router.get("/ml/eta/profile")
async def proxy_ml_eta_profile(request: Request):
    return await _proxy_to_ml(request, "/api/v1/ml/eta/profile")


@router.post("/routing/optimize")
async def proxy_routing_optimize(request: Request):
    return await _proxy_to_ml(request, "/api/v1/routing/optimize")
