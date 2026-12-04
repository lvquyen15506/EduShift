from datetime import datetime

from pydantic import BaseModel, Field, field_validator


class ScheduleInput(BaseModel):
    title: str = Field(default='', max_length=200)
    start_time: datetime
    end_time: datetime
    type: str = 'STUDY'

    @field_validator('type')
    @classmethod
    def valid_type(cls, value: str) -> str:
        value = value.upper()
        if value not in {'STUDY', 'BUSY', 'FREE'}:
            raise ValueError('type phải là STUDY, BUSY hoặc FREE')
        return value


class ScheduleImport(BaseModel):
    items: list[ScheduleInput] = Field(max_length=500)
    replace: bool = False


class SchoolSyncRequest(BaseModel):
    username: str = Field(min_length=1)
    password: str = Field(min_length=1)
