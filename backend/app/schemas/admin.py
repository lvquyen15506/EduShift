from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from ..core.security import validate_new_password
from ..core.tax_code import SIMULATED_TAX_CODE, normalize_tax_code


class AdminUserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=80)
    email: EmailStr
    password: str
    role: str = Field(pattern=r'^(STUDENT|EMPLOYER|ADMIN)$')
    name: str = Field(min_length=2, max_length=200)
    tax_code: str | None = None
    is_simulated: bool = False

    @model_validator(mode='after')
    def check_simulated(self):
        if self.is_simulated and self.role != 'EMPLOYER':
            raise ValueError('Chỉ doanh nghiệp mới có loại mô phỏng')
        if self.is_simulated and self.tax_code:
            raise ValueError(SIMULATED_TAX_CODE)
        return self

    @field_validator('tax_code')
    @classmethod
    def check_tax_code(cls, value: str | None) -> str | None:
        return normalize_tax_code(value)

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
    tax_code: str | None = None

    @field_validator('tax_code')
    @classmethod
    def check_tax_code(cls, value: str | None) -> str | None:
        return normalize_tax_code(value)


class VerificationUpdate(BaseModel):
    is_verified: bool


class SystemSettingUpdate(BaseModel):
    value: str = Field(max_length=1_500_000)
