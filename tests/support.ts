import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { PaySafe } from "paysafe-tz"

const here = dirname(fileURLToPath(import.meta.url))

export function fixture<T = Record<string, unknown>>(name: string): T {
  return JSON.parse(readFileSync(join(here, "fixtures", `${name}.json`), "utf8")) as T
}

export interface Vector {
  secret: string
  timestamp: number
  body: string
  signature: string
  header: string
  nowValid: number
  tamperedBody: string
}

export const TEST_KEY = "paysafe_test_9f2Kx7Qm3Rt8Vw2Yz5Ab1Cd4Ef6Gh9Jk"

/** A PaySafe client whose fetch answers from a queue. */
export function fakeClient(responses: Array<{ status: number; body: unknown }>): { client: PaySafe; urls: string[] } {
  const urls: string[] = []
  const queue = [...responses]
  const client = new PaySafe({
    apiKey: TEST_KEY,
    baseUrl: "https://api.test.invalid",
    maxRetries: 0,
    fetch: (url) => {
      urls.push(url)
      const next = queue.shift()
      if (!next) return Promise.reject(new Error("no queued response"))
      return Promise.resolve(
        new Response(JSON.stringify(next.body), {
          status: next.status,
          headers: { "content-type": "application/json", "x-request-id": "req_test" },
        }),
      )
    },
  })
  return { client, urls }
}

export function webhookRequest(body: string, header: string | null, method = "POST"): Request {
  const headers = new Headers({ "content-type": "application/json" })
  if (header !== null) headers.set("PaySafe-Signature", header)
  return new Request("http://localhost/api/paysafe/webhook", { method, headers, body: method === "POST" ? body : null })
}
