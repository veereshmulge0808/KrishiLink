from app.routers.auth import router as auth_router
from app.routers.catalog import router as catalog_router
from app.routers.farmers import router as farmers_router
from app.routers.buyers import router as buyers_router
from app.routers.orders import router as orders_router
from app.routers.hubs import router as hubs_router
from app.routers.admin import router as admin_router
from app.routers.driver import router as driver_router
from app.routers.frontend_bridge import router as bridge_router
from app.routers.transfers import router as transfers_router
from app.routers.events import router as events_router

__all__ = [
    "auth_router",
    "catalog_router",
    "farmers_router",
    "buyers_router",
    "orders_router",
    "hubs_router",
    "admin_router",
    "driver_router",
    "bridge_router",
    "transfers_router",
    "events_router",
]
