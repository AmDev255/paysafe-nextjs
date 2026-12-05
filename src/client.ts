import { ConfigurationError, PaySafe, type PaySafeOptions } from "paysafe-tz"

let cached: PaySafe | null = null
let cachedKey: string | null = null

function assertServer(): void {
  if (typeof window !== "undefined") {
    throw new ConfigurationError(
      "paysafe-tz-nextjs must only be used on the server; never expose the secret key to the browser",
    )
  }
}

/**
 * One PaySafe client per server process, built from PAYSAFE_SECRET_KEY (and PAYSAFE_BASE_URL) on first use.
 * Safe to call from Server Components, Route Handlers, Server Actions and middleware running on Node.
 */
export function getPaySafe(options: PaySafeOptions = {}): PaySafe {
  assertServer()
  const apiKey = options.apiKey ?? process.env["PAYSAFE_SECRET_KEY"] ?? null
  if (cached !== null && cachedKey === apiKey && Object.keys(options).length === 0) return cached
  const client = new PaySafe({ ...options, userAgentSuffix: `paysafe-nextjs/${VERSION}` })
  if (Object.keys(options).length === 0) {
    cached = client
    cachedKey = apiKey
  }
  return client
}

/** Drops the cached client (tests, key rotation). */
export function resetPaySafe(): void {
  cached = null
  cachedKey = null
}

export const VERSION = "0.1.0"
