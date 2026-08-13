import uuid
from functools import lru_cache

import chromadb
import numpy as np
from chromadb.utils.embedding_functions import DefaultEmbeddingFunction

from config import get_settings

settings = get_settings()
_embedding_fn = DefaultEmbeddingFunction()

FILENAME_MATCH_THRESHOLD = 0.3


@lru_cache
def get_client() -> chromadb.ClientAPI:
    return chromadb.PersistentClient(path=settings.chroma_persist_dir)


def _collection_name(chat_id: str) -> str:
    return f"chat_{chat_id}"


def get_collection(chat_id: str):
    return get_client().get_or_create_collection(
        name=_collection_name(chat_id),
        embedding_function=_embedding_fn,
    )


def add_chunks(chat_id: str, filename: str, chunks: list[str]) -> int:
    if not chunks:
        return 0
    collection = get_collection(chat_id)
    ids = [uuid.uuid4().hex for _ in chunks]
    metadatas = [{"filename": filename, "chunk_index": i} for i in range(len(chunks))]
    collection.add(ids=ids, documents=chunks, metadatas=metadatas)
    return len(chunks)


def query(chat_id: str, question: str, n_results: int = 8) -> list[dict]:
    collection = get_collection(chat_id)
    if collection.count() == 0:
        return []
    n_results = min(n_results, collection.count())
    result = collection.query(query_texts=[question], n_results=n_results)

    documents = result.get("documents") or [[]]
    metadatas = result.get("metadatas") or [[]]

    hits = []
    for doc, meta in zip(documents[0], metadatas[0]):
        hits.append({"content": doc, "filename": meta.get("filename"), "chunk_index": meta.get("chunk_index")})
    return hits


def delete_chat_collection(chat_id: str) -> None:
    try:
        get_client().delete_collection(_collection_name(chat_id))
    except Exception:
        pass


def _cosine_similarity(a: list[float], b: list[float]) -> float:
    a_arr, b_arr = np.array(a), np.array(b)
    denom = np.linalg.norm(a_arr) * np.linalg.norm(b_arr)
    return float(np.dot(a_arr, b_arr) / denom) if denom else 0.0


def _readable_filename(filename: str) -> str:
    stem = filename.rsplit(".", 1)[0]
    return stem.replace("_", " ").replace("-", " ")


def filter_filenames_by_purpose(
    filenames: list[str], purpose: str, threshold: float = FILENAME_MATCH_THRESHOLD
) -> list[dict]:
    if not purpose.strip():
        return [{"filename": f, "matched": True, "score": None} for f in filenames]

    texts = [purpose] + [_readable_filename(f) for f in filenames]
    embeddings = _embedding_fn(texts)
    purpose_embedding, filename_embeddings = embeddings[0], embeddings[1:]

    results = []
    for filename, embedding in zip(filenames, filename_embeddings):
        score = _cosine_similarity(purpose_embedding, embedding)
        results.append({"filename": filename, "matched": score >= threshold, "score": round(score, 4)})
    return results
