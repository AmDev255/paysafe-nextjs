import { afterEach, describe, expect, it } from "vitest"
import type { Payment } from "paysafe-tz"
import {
  createPaymentStatusHandler,
  getPaySafe,
  idempotencyKeyFor,
  resetPaySafe,
  toPublicStatus,
} from "../src/index.js"
import { fakeClient, fixture, TEST_KEY } from "./support.js"

const payment = fixture<{ responses: Record<string, { body: Payment }> }>("getPayment").responses["200"]!.body
const notFound = { error: { code: "not_found", message: "No such payment", request_id: "req_nf" } }

describe("createPaymentStatusHandler", () => {
  it("returns only browser-safe fields", async () => {
    const { client, urls } = fakeClient([
      { status: 200, body: { ...payment, status: "succeeded", reference: "order-1" } },
    ])
    const GET = createPaymentStatusHandler({ client })
    const response = await GET(new Request("http://localhost/api/paysafe/payments/x"), {
      params: Promise.resolve({ id: payment.id }),
    })
    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    const body = (await response.json()) as Record<string, unknown>
    expect(body).toEqual({
      id: payment.id,
      status: "succeeded",
      amount: payment.amount,
      currency: "TZS",
      reference: "order-1",
      failure_code: null,
      expires_at: payment.expires_at,
      succeeded_at: payment.succeeded_at,
      terminal: true,
    })
    expect(JSON.stringify(body)).not.toContain("+255")
    expect(urls[0]).toBe(`https://api.test.invalid/v1/payments/${payment.id}`)
  })

  it("answers 404 for bad ids, unknown payments and unauthorized callers without leaking", async () => {
    const { client } = fakeClient([
      { status: 404, body: notFound },
      { status: 200, body: payment },
    ])
    const GET = createPaymentStatusHandler<{ id: string }>({ client, authorize: () => false })
    expect((await GET(new Request("http://localhost/"), { params: { id: "../balance" } })).status).toBe(404)
    expect((await GET(new Request("http://localhost/"), { params: { id: "pay_unknown" } })).status).toBe(404)
    expect((await GET(new Request("http://localhost/"), { params: { id: payment.id } })).status).toBe(404)
  })

  it("maps upstream failures to 502 with the request id", async () => {
    const { client } = fakeClient([
      { status: 503, body: { error: { code: "service_unavailable", message: "x", request_id: "req_up" } } },
    ])
    const GET = createPaymentStatusHandler<{ id: string }>({ client })
    const response = await GET(new Request("http://localhost/"), { params: { id: payment.id } })
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ error: "upstream", request_id: "req_up" })
  })

  it("toPublicStatus flags terminal states", () => {
    expect(toPublicStatus({ ...payment, status: "processing" }).terminal).toBe(false)
    expect(
      toPublicStatus({ ...payment, status: "failed", failure: { code: "customer_declined", message: null } })
        .failure_code,
    ).toBe("customer_declined")
  })
})

describe("getPaySafe", () => {
  afterEach(() => {
    resetPaySafe()
    delete process.env["PAYSAFE_SECRET_KEY"]
  })

  it("caches one client per key", () => {
    process.env["PAYSAFE_SECRET_KEY"] = TEST_KEY
    const a = getPaySafe()
    const b = getPaySafe()
    expect(a).toBe(b)
    expect(a.environment).toBe("test")
    resetPaySafe()
    expect(getPaySafe()).not.toBe(a)
  })

  it("does not cache customised clients", () => {
    process.env["PAYSAFE_SECRET_KEY"] = TEST_KEY
    expect(getPaySafe({ maxRetries: 0 })).not.toBe(getPaySafe({ maxRetries: 0 }))
  })
})

describe("idempotencyKeyFor", () => {
  it("builds stable keys and rejects unsafe ids", () => {
    expect(idempotencyKeyFor("order-8812")).toBe("order-8812-attempt-1")
    expect(idempotencyKeyFor("order:8812", 3)).toBe("order:8812-attempt-3")
    expect(() => idempotencyKeyFor("order 8812")).toThrow()
    expect(() => idempotencyKeyFor("x", 0)).toThrow()
  })
})
