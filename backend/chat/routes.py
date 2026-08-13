from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from auth.dependencies import get_current_user
from chat.schemas import CreateChatRequest, UpdateChatRequest
from database.db import get_db
from database.models import Chat, Message, User
from rag.vector_store import delete_chat_collection
from utils.responses import ok

router = APIRouter(prefix="/chat", tags=["chat"])


async def get_owned_chat(chat_id: str, user: User, db: AsyncSession) -> Chat:
    chat = await db.get(Chat, chat_id)
    if chat is None or chat.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat not found")
    return chat


@router.get("/list")
async def list_chats(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    result = await db.scalars(
        select(Chat).where(Chat.user_id == user.id).order_by(Chat.updated_at.desc())
    )
    chats = result.all()
    return ok([{"chat_id": c.chat_id, "title": c.title} for c in chats])


@router.post("/create", status_code=status.HTTP_201_CREATED)
async def create_chat(
    payload: CreateChatRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    chat = Chat(user_id=user.id, title=payload.title)
    db.add(chat)
    await db.commit()
    await db.refresh(chat)
    return ok({"chat_id": chat.chat_id, "title": chat.title}, message="Chat created", status_code=201)


@router.patch("/{chat_id}")
async def update_chat_title(
    chat_id: str,
    payload: UpdateChatRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    chat = await get_owned_chat(chat_id, user, db)
    chat.title = payload.title
    await db.commit()
    await db.refresh(chat)
    return ok({"chat_id": chat.chat_id, "title": chat.title}, message="Chat renamed")


@router.delete("/{chat_id}")
async def delete_chat(
    chat_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    chat = await get_owned_chat(chat_id, user, db)
    await db.delete(chat)
    await db.commit()
    delete_chat_collection(chat_id)
    return ok(None, message="Chat deleted")


@router.get("/{chat_id}/history")
async def get_history(
    chat_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_owned_chat(chat_id, user, db)
    result = await db.scalars(
        select(Message).where(Message.chat_id == chat_id).order_by(Message.created_at.asc())
    )
    messages = result.all()
    return ok(
        [
            {
                "role": m.role,
                "content": m.content,
                "sources": m.sources,
                "timestamp": m.created_at.isoformat(),
            }
            for m in messages
        ]
    )
