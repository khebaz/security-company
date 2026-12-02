# Phase 4 — PayPal fallback scaffolding

**Status:** fallback scaffolding. **NOT implemented; NOT charging; NOT activating.** User may use PayPal if DPO Pay is problematic and will provide a **link**. No PayPal adapter verified; no `Client-Id`/`Secret`; no PCI. 

## Provider
`PAYMENT_PROVIDER=paypal` (`PaymentProviderName='paypal'`). 

## Provided link (not invented; not verified paid)
`PAYMENT_PAYPAL_LINK` / `PAYPAL_LINK` / `PAYMENT_PAYPAL_CHECKOUT_URL` = provided link. `paypalProvider.createCheckout` returns `checkoutUrl` **only if link provided**; **not a verified paid checkout; nothing charged; not activated**; `notImplemented` otherwise. `checkoutSessionId=paypal-...`. 

## Optional (not implemented; nothing invented)
`PAYMENT_PAYPAL_CLIENT_ID` / `PAYPAL_CLIENT_ID`; `PAYMENT_PAYPAL_MERCHANT_EMAIL`; `PAYMENT_PAYPAL_WEBHOOK_ID` / `PAYPAL_WEBHOOK_ID`; `PAYMENT_WEBHOOK_SECRET`. 

## Webhooks — NOT implemented
PayPal webhook signature verification (`PAYPAL-TRANSMISSION-ID`, `PAYPAL-TRANSMISSION-TIME`, `PAYPAL-TRANSMISSION-SIG`, `PAYPAL-CERT-URL`, `PAYPAL-AUTH-ALGO`, `PAYPAL-WEBHOOK-ID`) is **not** implemented; my HMAC `PAYMENT_WEBHOOK_SECRET` scaffold does **NOT** apply. `verifyWebhook`→null; `retrieveTransaction`→null; `refund`→notImplemented. `app/api/payments/webhook` `paypal`→`notImplemented`; **no activation; no charging.** 

## Still required before real PayPal money
Confirm PayPal account + link + adapter + webhook verification + legal + staging + no source + no customer activation. 
