from pydantic import BaseModel, Field


class AskRequest(BaseModel):
    chat_id: str
    question: str = Field(min_length=1)
