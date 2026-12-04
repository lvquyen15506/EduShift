import uuid

from pydantic import BaseModel, Field


class ApplicationCreate(BaseModel):
    shift_id: uuid.UUID


class InvitationCreate(BaseModel):
    student_id: uuid.UUID


class InvitationResponse(BaseModel):
    accept: bool


class CancellationRequest(BaseModel):
    reason: str = Field(min_length=5, max_length=1000)


class LeaveDecision(BaseModel):
    approve: bool
    reason: str | None = Field(default=None, max_length=1000)


class ReviewCreate(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str = Field(default='', max_length=1000)
