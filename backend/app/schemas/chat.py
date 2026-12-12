from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    # The Android app allows 2000 characters; only the first 1000 are used.
    message: str = Field(min_length=1, max_length=2000)
    # Only guests send history (signed-in users' history is read from the server); at most a few
    # recent turns are used, and the client's "assistant" turns are never trusted as the bot's words.
    history: list[dict[str, str]] = Field(default_factory=list, max_length=20)
    # The web chat renders [label](/path) links; other clients get plain text.
    rich: bool = False
