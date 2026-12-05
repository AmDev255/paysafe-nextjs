import { createPaymentStatusHandler } from "paysafe-tz-nextjs"

// Browser-safe payment status for the checkout page to poll. Add `authorize` to tie the payment
// to the current user's session (for example by comparing payment.reference with their order).
export const GET = createPaymentStatusHandler()
