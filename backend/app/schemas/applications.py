import uuid
from typing import Literal

from pydantic import BaseModel, Field


class ApplicationCreate(BaseModel):
    shift_id: uuid.UUID


class InvitationCreate(BaseModel):
    student_id: uuid.UUID


class BulkInvitationCreate(BaseModel):
    student_ids: list[uuid.UUID] = Field(min_length=1, max_length=20)


class BulkDecision(BaseModel):
    action: Literal['ACCEPT', 'REJECT']
    application_ids: list[uuid.UUID] = Field(min_length=1, max_length=100)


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
