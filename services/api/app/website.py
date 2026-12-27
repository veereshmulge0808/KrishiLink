"""The built website, served by the API so that both have one address."""
from pathlib import Path

from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException
from starlette.responses import Response
from starlette.types import Scope


class Website(StaticFiles):
    async def get_response(self, path: str, scope: Scope) -> Response:
        try:
            response = await super().get_response(path, scope)
        except HTTPException as error:
            # /buyer/orders and the like are pages of the app, not files. A missing file or API address stays missing
            if error.status_code != 404 or path.startswith("api/") or Path(path).suffix:
                raise
            path, response = "index.html", await super().get_response("index.html", scope)
        # The names in assets/ change with their content. Everything else is checked for a newer one
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable" if path.startswith("assets/") else "no-cache"
        return response
