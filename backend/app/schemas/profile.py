from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from ..core.tax_code import normalize_tax_code


class ProfileUpdate(BaseModel):
    model_config = ConfigDict(extra='forbid')
    username: str | None = Field(default=None, max_length=80)
    email: EmailStr | None = None
    full_name: str | None = Field(default=None, max_length=150)
    company_name: str | None = Field(default=None, max_length=200)
    phone: str | None = Field(default=None, max_length=30)
    university: str | None = Field(default=None, max_length=200)
    major: str | None = Field(default=None, max_length=200)
    skills: str | None = Field(default=None, max_length=1000)
    address: str | None = Field(default=None, max_length=300)
    tax_code: str | None = Field(default=None, max_length=30)

    @field_validator('tax_code')
    @classmethod
    def check_tax_code(cls, value: str | None) -> str | None:
        return normalize_tax_code(value)


class AvatarUpdate(BaseModel):
    # A data URL of up to 2 MB of image bytes (base64 adds ~33%).
    avatar_data: str | None = Field(default=None, max_length=2_900_000)


class LocationUpdate(BaseModel):
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)

    @field_validator('longitude')
    @classmethod
    def coordinate_pair(cls, value: float | None, info):
        if (value is None) != (info.data.get('latitude') is None):
            raise ValueError('Cần nhập đủ vĩ độ và kinh độ')
        return value
