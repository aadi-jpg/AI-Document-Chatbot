from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ai.gemini_client import generate_answer, generate_title
from ai.schemas import AskRequest
from auth.dependencies import get_current_user
from chat.routes import get_owned_chat
from database.db import get_db
from database.models import Message, User
from rag.vector_store import query as query_chunks
from utils.responses import ok

router = APIRouter(prefix="/ai", tags=["ai"])


@router.post("/ask")
async def ask(
    payload: AskRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    chat = await get_owned_chat(payload.chat_id, user, db)

    existing_count = await db.scalar(
        select(func.count()).select_from(Message).where(Message.chat_id == chat.chat_id)
    )
    is_first_message = existing_count == 0

    db.add(Message(chat_id=chat.chat_id, role="user", content=payload.question))

    hits = query_chunks(chat.chat_id, payload.question)
    answer = generate_answer(payload.question, hits)
    sources = [{"filename": h["filename"], "chunk_index": h["chunk_index"]} for h in hits]

    db.add(Message(chat_id=chat.chat_id, role="assistant", content=answer, sources=sources))

    if is_first_message:
        chat.title = generate_title(payload.question)

    await db.commit()

    return ok({"answer": answer, "sources": sources})
