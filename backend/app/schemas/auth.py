from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

from ..core.security import validate_new_password
from ..core.tax_code import normalize_tax_code


class RegisterRequest(BaseModel):
    username: str | None = None
    email: EmailStr
    password: str
    role: str
    full_name: str | None = None
    company_name: str | None = None
    tax_code: str | None = None
    phone: str | None = None
    university: str | None = None
    major: str | None = None
    address: str | None = None

    @field_validator('tax_code')
    @classmethod
    def check_tax_code(cls, value: str | None) -> str | None:
        return normalize_tax_code(value)

    @field_validator('password')
    @classmethod
    def check_password(cls, value: str) -> str:
        return validate_new_password(value)


class LoginRequest(BaseModel):
    identifier: str
    password: str
    client: Literal['web', 'mobile'] | None = 'web'


class EmailOtpConfirm(BaseModel):
    email: EmailStr
    code: str = Field(pattern=r'^\d{6}$')


class RegisterVerifyRequest(EmailOtpConfirm):
    client: Literal['web', 'mobile'] | None = 'web'


class RefreshRequest(BaseModel):
    refresh_token: str | None = None


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetConfirm(EmailOtpConfirm):
    new_password: str

    @field_validator('new_password')
    @classmethod
    def check_new_password(cls, value: str) -> str:
        return validate_new_password(value)


class AccountDeleteRequest(BaseModel):
    password: str = Field(min_length=1, max_length=200)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=200)
    new_password: str = Field(max_length=200)
    client: Literal['web', 'mobile'] = 'web'

    @field_validator('new_password')
    @classmethod
    def check_new_password(cls, value: str) -> str:
        return validate_new_password(value)
