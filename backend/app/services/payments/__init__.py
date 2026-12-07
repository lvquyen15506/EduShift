from ...core.config import payments_mode
from .base import CallbackEvent, InvalidCallback, PaymentProvider, ProviderOrder
from .mock import MockProvider

__all__ = [
    'CallbackEvent',
    'InvalidCallback',
    'MockProvider',
    'PaymentProvider',
    'ProviderOrder',
    'get_provider',
]


def get_provider() -> MockProvider | None:
    """Return the active provider, or None when payments are disabled."""
    return MockProvider() if payments_mode() == 'mock' else None
