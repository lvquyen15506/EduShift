from pydantic import BaseModel, EmailStr, Field, field_validator

from ..core.security import validate_new_password


class AdminUserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=80)
    email: EmailStr
    password: str
    role: str = Field(pattern=r'^(STUDENT|EMPLOYER|ADMIN)$')
    name: str = Field(min_length=2, max_length=200)

    @field_validator('password')
    @classmethod
    def check_password(cls, value: str) -> str:
        return validate_new_password(value)


class AdminUserUpdate(BaseModel):
    username: str | None = Field(default=None, min_length=3, max_length=80)
    email: EmailStr | None = None
    name: str | None = Field(default=None, min_length=2, max_length=200)
    role: str | None = Field(default=None, pattern=r'^(STUDENT|EMPLOYER|ADMIN)$')
    is_active: bool | None = None


class VerificationUpdate(BaseModel):
    is_verified: bool


class SystemSettingUpdate(BaseModel):
    value: str = Field(max_length=1_500_000)
