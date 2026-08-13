from typing import Any

from fastapi.responses import JSONResponse


def envelope(data: Any = None, message: str = "OK", status: str = "success") -> dict:
    return {"status": status, "message": message, "data": data}


def ok(data: Any = None, message: str = "OK", status_code: int = 200) -> JSONResponse:
    return JSONResponse(status_code=status_code, content=envelope(data, message))
