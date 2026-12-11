import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class ShiftDetails(BaseModel):
    """Everything about a posted shift except when it happens."""

    title: str = Field(max_length=200)
    description: str = ''
    location: str = Field(max_length=300)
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


class ShiftSlot(BaseModel):
    start_time: datetime
    end_time: datetime


class ShiftCreate(ShiftDetails, ShiftSlot):
    pass


class ShiftBulkCreate(ShiftDetails):
    """The same shift on several days; every slot becomes its own shift and uses one post."""

    slots: list[ShiftSlot] = Field(min_length=1, max_length=31)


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


class ShiftUpdate(BaseModel):
    """Partial edit: only the fields sent change. Null is allowed only for the coordinates."""

    title: str | None = Field(default=None, max_length=200)
    description: str | None = None
    location: str | None = Field(default=None, max_length=300)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    start_time: datetime | None = None
    end_time: datetime | None = None
    hourly_rate: float | None = Field(default=None, ge=0)
    required_workers: int | None = Field(default=None, ge=1)
    required_skills: list[str] | None = None

    @model_validator(mode='after')
    def no_null_for_required_fields(self):
        nullable = {'latitude', 'longitude'}
        for name in self.model_fields_set - nullable:
            if getattr(self, name) is None:
                raise ValueError(f'{name}: không được để trống')
        return self

    @field_validator('title', 'location')
    @classmethod
    def required_text(cls, value: str | None):
        if value is not None and not value.strip():
            raise ValueError('Không được để trống')
        return value.strip() if value is not None else value
