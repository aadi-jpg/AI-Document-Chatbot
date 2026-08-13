from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_core.documents import Document

_splitter = RecursiveCharacterTextSplitter(chunk_size=700, chunk_overlap=150)


def split_documents(docs: list[Document]) -> list[str]:
    chunks = _splitter.split_documents(docs)
    return [c.page_content for c in chunks if c.page_content.strip()]
