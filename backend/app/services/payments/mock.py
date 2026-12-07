"""Mock gateway: never moves money. Callbacks are HMAC-signed like a real gateway's."""

import hashlib
import hmac
import json
import uuid

from pydantic import ValidationError

from ... import models
from ...core.config import payment_signing_secret
from ...schemas.plans_payments import PaymentWebhookInput
from .base import CallbackEvent, InvalidCallback, ProviderOrder


class MockProvider:
    name = 'MOCK'

    def create_order(self, payment: models.EmployerPayment) -> ProviderOrder:
        return ProviderOrder(
            redirect_url='/checkout/' + str(payment.id),
            provider_ref='MOCK-' + uuid.uuid4().hex[:10].upper(),
        )

    @staticmethod
    def sign(body: bytes) -> str:
        return hmac.new(payment_signing_secret(), body, hashlib.sha256).hexdigest()

    def build_signed_callback(
        self, payment_id: uuid.UUID, outcome: str, method: str | None
    ) -> tuple[bytes, str]:
        """Server-side stand-in for the gateway calling our webhook after the user pays."""
        payload = {
            'payment_id': str(payment_id),
            'outcome': outcome,
            'event_id': 'mock:' + str(payment_id),
            'method': method,
        }
        body = json.dumps(payload, separators=(',', ':')).encode()
        return body, self.sign(body)

    def verify_callback(self, body: bytes, signature: str) -> CallbackEvent:
        if not hmac.compare_digest(signature or '', self.sign(body)):
            raise InvalidCallback('Chữ ký không hợp lệ')
        try:
            event = PaymentWebhookInput.model_validate_json(body)
        except ValidationError as exc:
            raise InvalidCallback('Nội dung callback không hợp lệ') from exc
        return CallbackEvent(str(event.payment_id), event.outcome, event.event_id, event.method)

    def get_status(self, payment: models.EmployerPayment) -> str:
        return payment.status
