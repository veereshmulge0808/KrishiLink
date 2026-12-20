"""Lightweight in-process pub/sub event broker for Server-Sent Events (SSE).

Allows instant real-time updates from farmer listing mutations and catalog
updates to connected buyer/farmer/admin clients without requiring an external
broker in single-instance deployments. In multi-worker deployments clients also
pair SSE with periodic cache refresh for eventual consistency.
"""
from __future__ import annotations

import asyncio
import json
import logging
import threading
import time
from datetime import datetime, timezone
from typing import Any, AsyncIterator

logger = logging.getLogger(__name__)


class MarketplaceEventBroker:
    def __init__(self, max_queue_size: int = 64) -> None:
        self._lock = threading.Lock()
        self._subscribers: set[tuple[asyncio.AbstractEventLoop, asyncio.Queue[str]]] = set()
        self._max_queue_size = max_queue_size
        self._seq = 0

    def publish(self, event_type: str, payload: dict[str, Any] | None = None) -> None:
        """Thread-safe publish usable from sync FastAPI route handlers."""
        with self._lock:
            self._seq += 1
            event_id = self._seq
            subscribers = list(self._subscribers)

        message_data = {
            "event": event_type,
            "data": payload or {},
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        frame = (
            f"id: {event_id}\n"
            f"event: {event_type}\n"
            f"data: {json.dumps(message_data, default=str)}\n\n"
        )

        dead: list[tuple[asyncio.AbstractEventLoop, asyncio.Queue[str]]] = []
        for loop, queue in subscribers:
            if loop.is_closed():
                dead.append((loop, queue))
                continue

            def _enqueue(q: asyncio.Queue[str] = queue, msg: str = frame) -> None:
                try:
                    if q.full():
                        try:
                            q.get_nowait()
                        except asyncio.QueueEmpty:
                            pass
                    q.put_nowait(msg)
                except Exception as exc:  # pragma: no cover - defensive
                    logger.debug("Failed to enqueue SSE event: %s", exc)

            try:
                loop.call_soon_threadsafe(_enqueue)
            except RuntimeError:
                dead.append((loop, queue))

        if dead:
            with self._lock:
                for sub in dead:
                    self._subscribers.discard(sub)

    async def subscribe(self) -> AsyncIterator[str]:
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[str] = asyncio.Queue(maxsize=self._max_queue_size)
        entry = (loop, queue)
        with self._lock:
            self._subscribers.add(entry)
        try:
            # Initial comment lets proxies/browsers flush headers immediately
            yield f": connected {int(time.time())}\n\n"
            while True:
                try:
                    message = await asyncio.wait_for(queue.get(), timeout=20.0)
                    yield message
                except asyncio.TimeoutError:
                    yield f": heartbeat {int(time.time())}\n\n"
        finally:
            with self._lock:
                self._subscribers.discard(entry)

    @property
    def subscriber_count(self) -> int:
        with self._lock:
            return len(self._subscribers)


broker = MarketplaceEventBroker()


def publish_marketplace_event(event_type: str, payload: dict[str, Any] | None = None) -> None:
    broker.publish(event_type, payload)
