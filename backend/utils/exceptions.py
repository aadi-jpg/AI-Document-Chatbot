import logging

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

from utils.responses import envelope

logger = logging.getLogger("app.errors")


class CatchAllMiddleware(BaseHTTPMiddleware):
    """Catches unhandled exceptions inside CORSMiddleware so error responses still
    get CORS headers. A bare `Exception` handler registered via
    app.add_exception_handler runs at Starlette's outermost ServerErrorMiddleware,
    which sits OUTSIDE CORSMiddleware — this middleware must be added before
    CORSMiddleware so it ends up inside it instead."""

    async def dispatch(self, request: Request, call_next):
        try:
            return await call_next(request)
        except Exception:
            logger.exception("Unhandled exception on %s %s", request.method, request.url.path)
            return JSONResponse(
                status_code=500,
                content=envelope(None, "Internal server error", status="error"),
            )
