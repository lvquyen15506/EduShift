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


class TopupInput(BaseModel):
    # Whole thousands only, so amounts read cleanly on the ledger and in bank transfer notes.
    amount: int = Field(ge=10_000, le=50_000_000, multiple_of=1000)


class WalletAdjustInput(BaseModel):
    direction: str = Field(pattern=r'^(CREDIT|DEBIT)$')
    amount: int = Field(ge=1000, le=100_000_000)
    reason: str = Field(min_length=3, max_length=500)


PAYMENT_METHOD_PATTERN = r'^(QR|CARD|WALLET)$'


class MockPaymentInput(BaseModel):
    outcome: str = Field(pattern=r'^(SUCCESS|FAILED|CANCELLED)$')
    method: str | None = Field(default=None, pattern=PAYMENT_METHOD_PATTERN)


class RevokePaymentInput(BaseModel):
    reason: str = Field(default='', max_length=500)


class PaymentWebhookInput(BaseModel):
    payment_id: uuid.UUID
    outcome: str = Field(pattern=r'^(SUCCESS|FAILED|CANCELLED)$')
    event_id: str = Field(min_length=1, max_length=100)
    method: str | None = Field(default=None, pattern=PAYMENT_METHOD_PATTERN)
