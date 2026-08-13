from pydantic import BaseModel, Field


class FilterFilenamesRequest(BaseModel):
    filenames: list[str] = Field(min_length=1)
    purpose: str = ""
