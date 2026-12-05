# PaySafe Next.js SDK

Official Next.js integration for the [PaySafe](https://paysafe.co.tz) payments API, built on the Node.js SDK: verified webhook routes, a cached server client, a safe payment-status route and Server Action helpers for accepting mobile-money payments in Tanzania.

Part of the [PaySafe SDK directory](https://github.com/AmDev255/paysafe-sdks). API reference: https://paysafe.co.tz/docs.

## Features

- `createWebhookHandler` for App Router `route.ts`: raw-body signature verification, typed per-event handlers, deduplication hook, size limits, correct status codes so PaySafe retries only when it should
- `createPagesWebhookHandler` for the Pages Router with the matching `config` export
- `getPaySafe()`: one server-side client per process from `PAYSAFE_SECRET_KEY`, with a guard against browser use
- `createPaymentStatusHandler`: a browser-safe status route a checkout page can poll (no phone numbers or metadata leak), with an `authorize` hook
- `idempotencyKeyFor(orderId)`: stable idempotency keys for Server Actions so double submits never charge twice
- Everything else (29 API operations, retries, errors, models) comes from the [paysafe-tz](https://github.com/AmDev255/paysafe-node) Node.js SDK

## Installation

```bash
npm install paysafe-tz paysafe-tz-nextjs
```

Until both packages are on npm, install from the repositories: `npm install github:AmDev255/paysafe-node github:AmDev255/paysafe-nextjs`. This repository keeps a built copy of `paysafe-tz` under `vendor/` so its own tests run without the registry.

## Requirements

Next.js 14 or 15 (App Router) on Node.js 20 or newer. Depends on the `paysafe-tz` Node.js SDK as a peer dependency. Server-side only: the secret key never reaches the browser.

## Authentication

Create a secret key in the dashboard under API keys. Test keys start with `paysafe_test_`, live keys with `paysafe_live_`. Keep keys on the server; never ship them in browsers or mobile apps. The SDK reads `PAYSAFE_SECRET_KEY` when no key is passed.

## Sandbox setup

Use a `paysafe_test_` key. The sandbox is the same API with a simulated provider; the last four digits of the customer phone choose the outcome (`0000` succeeds, `1111` is declined, `4444` expires, see the [Sandbox guide](https://paysafe.co.tz/docs/sandbox)).

## Production setup

Switch to a `paysafe_live_` key once your organisation is verified. Register a live webhook endpoint and add your server's address to the project's IP allowlist. Nothing else changes.

## Quickstart

```ts
// app/api/paysafe/webhook/route.ts
import { createWebhookHandler } from "paysafe-tz-nextjs"

export const POST = createWebhookHandler({
  handlers: {
    "payment.succeeded": async (event) => {
      await markOrderPaid(event.data.object.reference)
    },
  },
})

// app/checkout/actions.ts
;("use server")
import { getPaySafe, idempotencyKeyFor } from "paysafe-tz-nextjs"

export async function startPayment(orderId: string, phone: string) {
  const payment = await getPaySafe().payments.create(
    { amount: 10000, customer: { phone }, reference: orderId },
    { idempotencyKey: idempotencyKeyFor(orderId) },
  )
  return payment.id
}

// app/api/paysafe/payments/[id]/route.ts
import { createPaymentStatusHandler } from "paysafe-tz-nextjs"
export const GET = createPaymentStatusHandler({
  authorize: (payment, request) => belongsToCurrentUser(payment.reference, request),
})
```

## Supported API resources

All API operations are available through `getPaySafe()`, which returns the full `paysafe-tz` client: payments, payment links, control numbers, refunds, balance and transactions, customers, transfers, webhook endpoints, events and webhook verification. See the [Node.js SDK README](https://github.com/AmDev255/paysafe-node#supported-api-resources) for the operation table.

## Usage examples

Runnable programs live in [`examples/`](examples/): authentication, creating and polling a payment, listing with pagination, refunds, payment links, control numbers, transfers, webhook endpoints, events and webhook verification, plus framework handlers under `examples/webhooks/`.

A complete App Router app lives in [`examples/app-router`](examples/app-router): a Server Action that creates the payment, a client component that polls the status route, and the webhook route. Copy `.env.example` to `.env.local`, run `npm install && npm run dev`, open http://localhost:3000 and pay with a sandbox number.

Pages Router projects use `createPagesWebhookHandler` and export `config = pagesWebhookConfig` so Next.js leaves the raw body alone (see `examples/app-router/pages-router-webhook.ts`).

Keep `paysafe-tz` and `paysafe-tz-nextjs` out of the browser bundle: use them only in Server Components, Route Handlers, Server Actions and `pages/api`. With Turbopack or webpack, listing them in `serverExternalPackages` (see `examples/app-router/next.config.ts`) keeps Node-only code on the server.

## Error handling

Handlers answer with HTTP codes that drive PaySafe's retry schedule: `400` for a missing or invalid signature (not retried), `405` for non-POST, `413` for bodies over 1 MiB, `500` when your handler throws (PaySafe retries later), `200` otherwise, including `duplicate` when your `dedupe` callback reports an already-processed event id. API errors inside your handlers or actions are the `paysafe-tz` error classes (`ApiError` and subclasses, `ApiConnectionError`, `InvalidRequestError`); the status route maps them to `404` (unknown or unauthorised payment) and `502` (upstream failure, with the request id).

## Webhook integration

The handler reads the exact bytes PaySafe sent (`request.arrayBuffer()`), verifies `PaySafe-Signature` with HMAC-SHA256 and a constant-time comparison, enforces the 300 s tolerance, and only then parses JSON. Pass `secret: [current, previous]` while rotating your own copy of the secret, `dedupe` to skip repeated deliveries (same event id, possibly out of order), and `onError` to log failures to your monitoring. Register the endpoint URL in the dashboard or with `getPaySafe().webhookEndpoints.create(...)` and store the returned secret as `PAYSAFE_WEBHOOK_SECRET`.

## Testing

```bash
npm install
npm run check        # prettier, eslint, tsc, vitest, build
cd examples/app-router && npm install && npm run build
```

Tests drive the handlers with Web `Request` objects and the shared webhook vector in `tests/fixtures/`; no network access is needed. Set `PAYSAFE_SECRET_KEY` to a `paysafe_test_` key to run the example app against the sandbox.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Report security issues as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
