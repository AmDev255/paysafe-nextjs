"use server"

import { getPaySafe, idempotencyKeyFor } from "paysafe-tz-nextjs"

/**
 * Creates the payment on the server. The idempotency key comes from the order id, so a retried
 * action or a double submit replays the first response instead of charging twice.
 */
export async function startPayment(orderId: string, phone: string, amount: number) {
  const client = getPaySafe()
  const payment = await client.payments.create(
    { amount, customer: { phone }, reference: orderId, description: `Order ${orderId}` },
    { idempotencyKey: idempotencyKeyFor(orderId) },
  )
  return { id: payment.id, status: payment.status }
}
