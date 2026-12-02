# Phase 4 — DPO Pay (DPO Pay by Network) adapter scaffolding

**Status:** scaffolding only. **NOT implemented without `CompanyToken`. NOT charging. NOT activating.** No legal/staging sign-off. Verified reading docs at `docs.dpopay.com` (not `dpopay.com` homepage which failed fetch; not invented). Payment billing separate from company payroll; integer minor units; USD subscription.

## Provider
`PAYMENT_PROVIDER=dpo-pay` (`PaymentProviderName='dpo-pay'`).

## Facts read from docs.dpopay.com
- **DPO Pay by Network**; internal **3G / 3GDirectpay**; branding note. **Hosted checkout; no card data on your servers; no PCI.**
- **v6 + v7:** `POST https://secure.3gdirectpay.com/API/v6/` and `/API/v7/`; **XML**; `Content-Type: application/xml; charset=utf-8`; `Accept: application/xml`.
- **`CompanyToken`** merchant secret → `PAYMENT_SECRET_KEY`. **`CompanyToken` required. NOT invented. NOT `NEXT_PUBLIC_*`.**
- **`createToken`** (`Request=createToken`; `PaymentAmount`,`PaymentCurrency`,`CompanyRef`,`RedirectURL`,`BackURL`,`CompanyRefUnique`,`PTL`,customer,`Services/Service/ServiceType`); returns **`TransToken`**.
- **Redirect** `https://secure.3gdirectpay.com/pay.asp?ID={TransToken}`. 
- **`RedirectURL`** cosmetic; **`BackURL` webhook final truth**; HTTPS `RedirectURL`+`BackURL`.
- **`pushPayments`** server-to-server XML `API3G`; `Result` **`000` paid**; return **`<API3G><Response>OK</Response></API3G>` HTTP 200**; log `TransToken`,`TransRef`,`CompanyRef`,`Result`. **No documented HMAC webhook secret.** 
- **`verifyToken`** (`Request=verifyToken`,`CompanyToken`,`TransactionToken`/`CompanyRef`,`VerifyTransaction`,`ACCref`,customer...); verify on return; **<30 min**; `Result=000`; `001` authorized; **`002` over/underpaid NOT silently paid**; `003/005/007`; `900` not paid; `901` declined; `902` mismatch; `903` time limit; `904` cancelled; `801/802/803/804/950`. 
- **Going live:** test creds from DPO; **same creds → live when approved**; HTTPS; **HTTP 200 OK**; smoke `1.00` USD. **Refund/Void** (not wired). 
- **`PAYMENT_DPO_BASE_URL`**; `PAYMENT_DPO_API_VERSION=v6|v7` (`PAYMENT_DPO_BASE_URL` v6/v7); **`PAYMENT_WEBHOOK_SECRET` optional; NOT required for DPO pushPayments; NOT invented.** 

## Scaffolding
- `lib/dpoPay.ts`: `DPO_PAY_NAME`, `dpoPayConfig`, `buildCreateTokenXml`, `buildVerifyTokenXml`, `dpoResultToStatus`, `parsePushPayments`, `dpoPayProvider`, `DPO_OK_XML`, minimal XML, `notImplemented`. 
- `createCheckout` `notImplemented` if no `CompanyToken`; real `createToken` fetch + `TransToken` if token + HTTPS; **nothing charged; not activated**. 
- `verifyWebhook` parses `pushPayments` + **server `verifyToken` re-check** (`Result=000`, amount/currency caller-must-match); **NO activation; NOT recording real payments yet**; route returns `OK`. 
- `retrieveTransaction` `verifyToken`; `refund` `notImplemented`. 
- `app/api/payments/webhook` `dpo-pay`: optional signature if configured; `OK`; `X-Activated=false`. 
- `app/api/payments/checkout` `dpo-pay`. 

## NOT implemented
Real charging, `payment_transactions`/`subscription_payments` recording, atomic activate, renewal, refund/void, `CompanyToken`, sandbox keys, payout, legal, staging, `platform_admins`+2FA. **`no source`.** 
