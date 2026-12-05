import { InvalidRequestError } from "paysafe-tz"

/**
 * Builds a stable Idempotency-Key from something you already store, such as an order id,
 * so a retried Server Action or a double-submitted form cannot charge twice.
 */
export function idempotencyKeyFor(orderId: string, attempt = 1): string {
  if (!/^[A-Za-z0-9._:-]{1,200}$/.test(orderId)) {
    throw new InvalidRequestError("orderId must be 1 to 200 characters of letters, digits, . _ : -", "orderId")
  }
  if (!Number.isInteger(attempt) || attempt < 1)
    throw new InvalidRequestError("attempt must be a positive integer", "attempt")
  return `${orderId}-attempt-${attempt}`
}
