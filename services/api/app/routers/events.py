from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse
from app.services.events import broker

router = APIRouter(prefix="/events", tags=["Realtime Events"])


@router.get("/stream")
async def stream_marketplace_events(request: Request):
    """Server-Sent Events stream for live farmer-to-buyer marketplace updates.

    Events emitted:
      - crop.created
      - listing.created
      - listing.updated
      - listing.cancelled
      - price.published
    """

    async def event_generator():
        async for frame in broker.subscribe():
            if await request.is_disconnected():
                break
            yield frame

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
