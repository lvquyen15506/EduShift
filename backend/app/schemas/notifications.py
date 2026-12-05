from pydantic import BaseModel, Field


class NotificationPolicyUpdate(BaseModel):
    title_template: str | None = Field(default=None, min_length=1, max_length=220)
    body_template: str | None = Field(default=None, min_length=1, max_length=2000)
    in_app_enabled: bool | None = None
    email_enabled: bool | None = None
    push_enabled: bool | None = None


class PushTokenInput(BaseModel):
    token: str = Field(
        min_length=20, max_length=250, pattern=r'^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$'
    )
    platform: str = Field(pattern='^(android|ios)$')
