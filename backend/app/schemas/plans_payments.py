import uuid

from pydantic import BaseModel, Field


class EmployerPlanOut(BaseModel):
    code: str
    name: str
    post_limit: int | None
    price: int
    is_active: bool


class PlanInput(BaseModel):
    code: str = Field(min_length=2, max_length=40, pattern=r'^[A-Z0-9_]+$')
    name: str = Field(min_length=2, max_length=120)
    post_limit: int = Field(ge=1, le=100000)
    price: int = Field(ge=1000, le=1000000000)
    duration_days: int = Field(ge=1, le=3650)
    description: str = Field(default='', max_length=2000)
    is_active: bool = True


class PlanUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    post_limit: int | None = Field(default=None, ge=1, le=100000)
    price: int | None = Field(default=None, ge=1000, le=1000000000)
    duration_days: int | None = Field(default=None, ge=1, le=3650)
    description: str | None = Field(default=None, max_length=2000)
    is_active: bool | None = None


class CheckoutInput(BaseModel):
    plan_id: uuid.UUID


class SandboxPaymentInput(BaseModel):
    outcome: str = Field(pattern=r'^(SUCCESS|FAILED|CANCELLED)$')


class PaymentWebhookInput(BaseModel):
    payment_id: uuid.UUID
    outcome: str = Field(pattern=r'^(SUCCESS|FAILED|CANCELLED)$')
    event_id: str = Field(min_length=1, max_length=100)
