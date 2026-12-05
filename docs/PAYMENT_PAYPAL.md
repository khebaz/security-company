# PayPal payments (real verification / activation / webhook)

**Status:** implemented in code. Automatic activation works **only when a
server-side PayPal REST secret and webhook id are configured**. Without them
the fixed-price hosted buttons still take a payment, but activation is manual
(nothing is auto-activated). No card data is stored here (PayPal-hosted
checkout; no PCI). Subscription billing is separate from company payroll.

## Confirmed hosted buttons (owner-provided)

| Plan | Price | Hosted button id |
|---|---|---|
| 3 Months | $105 | `8XQXCWEJUY2L2` |
| 6 Months | $210 | `6LA7N4L2N83CY` |
| 12 Months | $420 | `8FW4QJVRK838E` |
| 24 Months | $840 | `DHAX4UAWBA3ZE` |
| Life Time | $1,000 once-off | `FRVTDV5QRWTJY` |

Public SDK client id (not a secret):
`BAAZKoDSdYxgGcEqTAAni2jchK5MhMJctI2HHdzXuZf7VkcqhpmDR1VeSsSLqaeKN0qHgcP0knEhtOU7yY`
(override with `PAYPAL_CLIENT_ID`; it is intentionally readable in the browser).

## Environment

```env
PAYMENT_PROVIDER=paypal
PAYMENT_SANDBOX=true

# Public SDK client id (safe to ship):
PAYMENT_PAYPAL_CLIENT_ID=BAAZ...
# SERVER-ONLY REST secret (never NEXT_PUBLIC_*):
PAYMENT_PAYPAL_CLIENT_SECRET=...
# Webhook id from the PayPal dashboard:
PAYMENT_PAYPAL_WEBHOOK_ID=...

APP_URL=https://your-domain.example
# optional overrides:
# PAYMENT_PAYPAL_API_BASE=https://api-m.sandbox.paypal.com
# PAYMENT_PAYPAL_RETURN_URL=https://your-domain.example/api/payments/paypal/return
# PAYMENT_PAYPAL_CANCEL_URL=https://your-domain.example/subscribe/status?state=cancelled
```

Sandbox uses `https://api-m.sandbox.paypal.com`; `PAYMENT_SANDBOX=false` uses
`https://api-m.paypal.com`.

## Flow (automatic mode)

1. `POST /api/subscribe` creates a **pending** subscription (price from the
   stored plan; company row registered as `Pending payment`).
2. `POST /api/legal/accept-public` records append-only acceptance of the draft
   legal docs for that subscription (random `subscriptionId` + `companyId`
   capability).
3. `POST /api/payments/checkout` creates a PayPal **Orders v2** order with:
   - exact server-derived amount,
   - `custom_id = subscriptionId`,
   - `intent=CAPTURE`, `shipping_preference=NO_SHIPPING`.
   It returns the PayPal `payer-action`/`approve` URL.
4. Buyer approves on PayPal; PayPal redirects to
   `GET /api/payments/paypal/return`.
5. The return handler **captures** the order server-side, re-fetches it, and
   checks `status=COMPLETED`, `custom_id`, amount and currency against the
   stored plan. A browser "success" URL alone proves nothing.
6. Verified payment is recorded idempotently in `payment_transactions` +
   `subscription_payments`; activation requires accepted legal docs and is
   performed by the `system` actor.
7. PayPal webhooks (`PAYMENT.CAPTURE.COMPLETED`, etc.) are verified with
   `POST /v1/notifications/verify-webhook-signature` and go through the same
   idempotent completion path. Non-paid events are recorded for audit only.

## Hosted-button fallback (manual matching)

Hosted buttons are fixed-price links and cannot carry `custom_id`, so a
payment cannot be tied to one subscription automatically. The subscribe page
uses them only when REST credentials are absent and shows the subscription
reference the buyer must quote. An administrator must match the payment before
activation. **No automatic activation in this mode.**

## Routes

- `POST /api/subscribe` — pending only.
- `GET /api/subscribe/status` — server status for one subscription.
- `POST /api/legal/accept-public` — append-only legal acceptance.
- `POST /api/payments/checkout` — server-created order.
- `GET /api/payments/paypal/return` — capture + verify + activate.
- `POST /api/payments/webhook` — verified webhooks, idempotent.

## Guarantees

- Amounts are integer minor units in code; decimal only at the API boundary.
- Client-supplied amounts are ignored (server reads the plan).
- Payment/audit rows are append-only; duplicate order ids cannot double-activate.
- Expiry/cancel never deletes tenant data.
- No customer self-activation.
- Secrets stay server-side.

## Still required before taking real money

- PayPal REST app secret + webhook id in the deployment environment.
- Register the webhook URL and subscribe to capture events in PayPal.
- Counsel-approved legal text (currently drafts).
- Staging/production sign-off, backups/restore test, and a live smoke test.
