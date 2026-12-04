import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ShiftCreate(BaseModel):
    title: str
    description: str = ''
    location: str
    start_time: datetime
    end_time: datetime
    # Optional for older clients, but a negative wage is never valid.
    hourly_rate: float = Field(default=0, ge=0)
    required_workers: int = Field(default=1, ge=1)
    required_skills: list[str] = []
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)

    @field_validator('title', 'location')
    @classmethod
    def required_text(cls, value: str):
        value = value.strip()
        if not value:
            raise ValueError('Không được để trống')
        return value

    @field_validator('longitude')
    @classmethod
    def coordinate_pair(cls, value: float | None, info):
        if (value is None) != (info.data.get('latitude') is None):
            raise ValueError('Cần nhập đủ vĩ độ và kinh độ')
        return value


class ShiftOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    title: str
    description: str | None
    location: str
    start_time: datetime
    end_time: datetime
    hourly_rate: float | None
    required_workers: int
    required_skills: list[str]
    status: str
    applicants: int


class ShiftStatusUpdate(BaseModel):
    status: str
