"""``stub`` PaymentProvider: local testing only, collects nothing and marks every invoice paid.

Use it to exercise upgrades, downgrades and the billing cycle end to end without a real payment
account (NFR-01, specs/billing.md §8). Customers are registered with deterministic ids, upgrades
apply immediately (no redirect), and each invoice is reported back as ``paid`` with an amount of 0
actually charged. There are no webhooks and no customer portal.

Never run it in production: it would hand out paid Plans for free. ``Settings.validate_for_production``
refuses to start with ``PAYMENT_PROVIDER=stub``.
"""

from __future__ import annotations

from collections.abc import Mapping

from codura_docs.ports.payments import (
    BillingAccount,
    CheckoutRequest,
    CheckoutSession,
    ExternalInvoiceRef,
    InvoiceDraft,
    ProviderEvent,
    WebhookVerificationError,
)


class StubPaymentProvider:
    name = "stub"
    immediate_upgrades = True

    async def ensure_customer(self, account: BillingAccount) -> str:
        return account.customer_id or f"stub_cus_{account.tenant_id}"

    async def create_checkout(self, req: CheckoutRequest) -> CheckoutSession:
        return CheckoutSession(id=f"stub_cs_{req.invoice_id}", url=None)

    async def report_invoice(self, invoice: InvoiceDraft) -> ExternalInvoiceRef:
        # Nothing is charged: the invoice keeps our amounts but is settled immediately.
        return ExternalInvoiceRef(
            provider_invoice_id=f"stub_in_{invoice.invoice_id}",
            hosted_url=None,
            status="paid",
        )

    async def customer_portal_url(self, customer_id: str, return_url: str) -> str | None:
        return None

    def verify_webhook(self, headers: Mapping[str, str], body: bytes) -> ProviderEvent:
        raise WebhookVerificationError("the stub provider has no webhooks")
