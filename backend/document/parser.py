import re
from pathlib import PureWindowsPath

from langchain_community.document_loaders import Docx2txtLoader, PyPDFLoader
from langchain_core.documents import Document
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

ALLOWED_EXTENSIONS = {"pdf", "docx", "pptx"}


def file_extension(filename: str) -> str:
    return filename.rsplit(".", 1)[-1].lower() if "." in filename else ""


# Characters Windows rejects in a filename, plus C0 control codes. Path
# separators are deliberately absent — base_filename splits on those first.
_ILLEGAL_FILENAME_CHARS = re.compile(r'[<>:"|?*\x00-\x1f]')


def base_filename(filename: str) -> str:
    """Flatten an uploaded filename to a bare base name the filesystem accepts.

    Folder uploads (<input webkitdirectory>) put the file's path *within the
    selected folder* on the wire — Chrome sends webkitRelativePath, e.g.
    "OS/Disk Scheduling.pdf". Joining that onto the chat dir points at a
    subdirectory that was never created, so the write fails. Documents are flat
    within a chat, so the folder structure carries no meaning here.

    PureWindowsPath splits on both "/" and "\\" regardless of the host OS, so a
    path from either kind of client is handled the same way. Sanitising after
    the split keeps a genuine drive prefix ("C:/OS/notes.pdf") parsed as a path
    rather than mangled into the name.
    """
    return _ILLEGAL_FILENAME_CHARS.sub("_", PureWindowsPath(filename).name)


def _shape_text(shape) -> list[str]:
    lines = []
    if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
        for sub_shape in shape.shapes:
            lines.extend(_shape_text(sub_shape))
        return lines

    if shape.has_text_frame:
        for paragraph in shape.text_frame.paragraphs:
            text = paragraph.text.strip()
            if text:
                lines.append(text)

    if shape.has_table:
        for row in shape.table.rows:
            cells = [cell.text.strip() for cell in row.cells]
            row_text = " | ".join(c for c in cells if c)
            if row_text:
                lines.append(row_text)

    return lines


def load_pptx(path: str) -> list[Document]:
    presentation = Presentation(path)
    docs = []
    for i, slide in enumerate(presentation.slides, start=1):
        lines = []
        for shape in slide.shapes:
            lines.extend(_shape_text(shape))
        content = "\n".join(lines).strip()
        if content:
            docs.append(Document(page_content=content, metadata={"slide": i}))
    return docs


def load_document(path: str, filename: str) -> list[Document]:
    ext = file_extension(filename)
    if ext == "pdf":
        return PyPDFLoader(path).load()
    elif ext == "docx":
        return Docx2txtLoader(path).load()
    elif ext == "pptx":
        return load_pptx(path)
    else:
        raise ValueError(f"Unsupported file type: .{ext}")
