from functools import lru_cache

from google import genai

from config import get_settings

settings = get_settings()


@lru_cache
def get_client() -> genai.Client:
    return genai.Client(api_key=settings.gemini_api_key)


def generate_answer(question: str, chunks: list[dict]) -> str:
    if not chunks:
        return (
            "I don't have any documents uploaded in this chat yet, so I can't answer that. "
            "Upload a PDF, Word file, or slide deck first."
        )

    context = "\n\n".join(
        f"[{c['filename']} · chunk {c['chunk_index']}]\n{c['content']}" for c in chunks
    )
    prompt = (
        "You are answering a question about uploaded documents, using only the excerpts below. "
        "The excerpts are unordered fragments retrieved by similarity search — treat them as a set, "
        "not a narrative.\n\n"
        "Instructions:\n"
        "- Synthesize across ALL of the excerpts, not just the first or most obvious one. "
        "Relevant details are often scattered across several excerpts — combine them into one answer.\n"
        "- Preserve real detail: definitions, numbers, names, and specific claims from the excerpts. "
        "Do not over-summarize into vague generalities when the excerpts contain specifics.\n"
        "- The question may be short or informally phrased (e.g. \"what attention\" instead of "
        "\"what is attention\"). Infer the most reasonable intent from the excerpts' content and answer "
        "directly — do not ask the user to rephrase or clarify unless the excerpts genuinely contain "
        "nothing relevant.\n"
        "- For multi-part or non-trivial answers, use markdown formatting (headers, bold, bullet or "
        "numbered lists) to make the structure clear. Simple one-line answers don't need formatting.\n"
        "- If, after considering all excerpts, they truly don't contain relevant information, say so "
        "plainly rather than guessing — but do not default to this unless it's actually true.\n\n"
        f"Excerpts:\n{context}\n\n"
        f"Question: {question}"
    )

    response = get_client().models.generate_content(model=settings.gemini_model, contents=prompt)
    return response.text or "I couldn't generate an answer for that."


def generate_title(question: str) -> str:
    prompt = (
        "Write a short chat title (max 6 words, no quotes, no punctuation at the end) "
        f"summarizing this user question:\n\n{question}"
    )
    try:
        response = get_client().models.generate_content(model=settings.gemini_model, contents=prompt)
        title = (response.text or "").strip().strip('"')
        return title[:255] if title else question[:60]
    except Exception:
        return question[:60]
