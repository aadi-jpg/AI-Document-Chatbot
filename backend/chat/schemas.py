from pydantic import BaseModel, Field


class CreateChatRequest(BaseModel):
    title: str = Field(default="New Chat", max_length=255)


class UpdateChatRequest(BaseModel):
    title: str = Field(min_length=1, max_length=255)
