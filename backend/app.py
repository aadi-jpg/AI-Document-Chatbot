from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from ai.routes import router as ai_router
from auth.routes import router as auth_router
from chat.routes import router as chat_router
from config import get_settings
from database import models  # noqa: F401  (registers tables on Base.metadata)
from database.db import init_db
from document.routes import router as document_router
from utils.exceptions import CatchAllMiddleware
from utils.responses import ok

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    yield


app = FastAPI(title="AI Document Chatbot", lifespan=lifespan)

# Order matters: added before CORSMiddleware so it ends up *inside* it (Starlette
# wraps middleware in reverse of add-order), letting CORSMiddleware still attach
# headers to error responses this middleware produces.
app.add_middleware(CatchAllMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(chat_router)
app.include_router(document_router)
app.include_router(ai_router)


@app.get("/health")
async def health():
    return ok({"status": "ok"})
