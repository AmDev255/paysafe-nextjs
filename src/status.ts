import { ApiError, InvalidRequestError, NotFoundError, type PaySafe, type Payment } from "paysafe-tz"
import { getPaySafe } from "./client.js"

/** The subset of a payment that is safe to send to a browser polling for the outcome. */
export interface PublicPaymentStatus {
  id: string
  status: Payment["status"]
  amount: number
  currency: string
  reference: string | null
  failure_code: string | null
  expires_at: string | null
  succeeded_at: string | null
  terminal: boolean
}

const TERMINAL = new Set(["succeeded", "failed", "cancelled", "expired", "partially_refunded", "refunded"])

export function toPublicStatus(payment: Payment): PublicPaymentStatus {
  return {
    id: payment.id,
    status: payment.status,
    amount: payment.amount,
    currency: payment.currency,
    reference: payment.reference,
    failure_code: payment.failure?.code ?? null,
    expires_at: payment.expires_at,
    succeeded_at: payment.succeeded_at,
    terminal: TERMINAL.has(payment.status),
  }
}

export interface PaymentStatusHandlerOptions {
  /** Client to use; defaults to getPaySafe(). */
  client?: PaySafe
  /**
   * Decide whether the caller may read this payment, for example by checking that the payment's
   * reference belongs to the current user's order. Return false to answer 404. Default: allow.
   */
  authorize?: (payment: Payment, request: Request) => boolean | Promise<boolean>
}

/**
 * App Router handler for `app/api/paysafe/payments/[id]/route.ts`:
 * `export const GET = createPaymentStatusHandler({ authorize })`.
 * Next.js 15 passes `params` as a Promise (the default type); on Next.js 14 use `createPaymentStatusHandler<{ id: string }>()`.
 * Answers a browser-safe status object (no phone number, no metadata) so a checkout page can poll.
 */
export function createPaymentStatusHandler<
  P extends { id: string } | Promise<{ id: string }> = Promise<{ id: string }>,
>(options: PaymentStatusHandlerOptions = {}): (request: Request, context: { params: P }) => Promise<Response> {
  return async (request, context) => {
    const { id } = await context.params
    const client = options.client ?? getPaySafe()
    try {
      const payment = await client.payments.get(id)
      if (options.authorize && !(await options.authorize(payment, request))) return json({ error: "not_found" }, 404)
      return json(toPublicStatus(payment), 200, { "Cache-Control": "no-store" })
    } catch (error) {
      if (error instanceof InvalidRequestError || error instanceof NotFoundError)
        return json({ error: "not_found" }, 404)
      if (error instanceof ApiError) return json({ error: "upstream", request_id: error.requestId }, 502)
      throw error
    }
  }
}

function json(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } })
}
