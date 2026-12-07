"""Payment provider interface. A real gateway adapter implements the same three calls."""

from dataclasses import dataclass
from typing import Protocol

from ... import models


@dataclass(frozen=True)
class ProviderOrder:
    redirect_url: str
    provider_ref: str


@dataclass(frozen=True)
class CallbackEvent:
    payment_id: str
    outcome: str  # SUCCESS | FAILED | CANCELLED
    event_id: str
    method: str | None = None


class InvalidCallback(Exception):
    """Signature or payload of a provider callback is not acceptable."""


class PaymentProvider(Protocol):
    name: str

    def create_order(self, payment: models.EmployerPayment) -> ProviderOrder: ...

    def verify_callback(self, body: bytes, signature: str) -> CallbackEvent: ...

    def get_status(self, payment: models.EmployerPayment) -> str: ...
