from pathlib import Path

from fastapi import APIRouter, Depends, Form, HTTPException, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from auth.dependencies import get_current_user
from chat.routes import get_owned_chat
from config import get_settings
from database.db import get_db
from database.models import Document, User
from document.parser import ALLOWED_EXTENSIONS, base_filename, file_extension, load_document
from document.schemas import FilterFilenamesRequest
from rag.chunking import split_documents
from rag.vector_store import add_chunks, filter_filenames_by_purpose
from utils.responses import ok

router = APIRouter(prefix="/document", tags=["document"])
settings = get_settings()

UPLOAD_DIR = Path(__file__).resolve().parent.parent / "uploads"


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile,
    chat_id: str = Form(...),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_owned_chat(chat_id, user, db)

    # Folder uploads send the file's path within the selected folder as the
    # filename ("OS/Disk Scheduling.pdf"); flatten it to the base name.
    filename = base_filename(file.filename or "")
    if not filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing filename")

    ext = file_extension(filename)
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type: .{ext}. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
        )

    contents = await file.read()
    if len(contents) > settings.max_upload_bytes:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="File too large")

    chat_dir = UPLOAD_DIR / chat_id
    chat_dir.mkdir(parents=True, exist_ok=True)
    dest = chat_dir / filename
    dest.write_bytes(contents)

    try:
        docs = load_document(str(dest), filename)
        chunks = split_documents(docs)
        chunk_count = add_chunks(chat_id, filename, chunks)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Could not process file: {exc}",
        )

    record = Document(chat_id=chat_id, filename=filename, chunk_count=chunk_count)
    db.add(record)
    await db.commit()

    return ok(
        {"filename": filename, "chunk_count": chunk_count},
        message="Document indexed",
        status_code=201,
    )


@router.post("/filter-filenames")
async def filter_filenames(
    payload: FilterFilenamesRequest,
    user: User = Depends(get_current_user),
):
    results = filter_filenames_by_purpose(payload.filenames, payload.purpose)
    return ok({"results": results})
