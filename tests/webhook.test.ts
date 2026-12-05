import { describe, expect, it } from "vitest"
import type { Event } from "paysafe-tz"
import { createPagesWebhookHandler, createWebhookHandler, pagesWebhookConfig } from "../src/index.js"
import { fixture, webhookRequest, type Vector } from "./support.js"

const v = fixture<Vector>("webhook-vector")
const tolerance = 10 ** 9

describe("createWebhookHandler (App Router)", () => {
  it("verifies and dispatches to the typed handler", async () => {
    const seen: string[] = []
    const POST = createWebhookHandler({
      secret: v.secret,
      tolerance,
      handlers: { "payment.succeeded": (event) => void seen.push(event.id) },
      onEvent: () => void seen.push("fallback"),
    })
    const response = await POST(webhookRequest(v.body, v.header))
    expect(response.status).toBe(200)
    expect(seen).toEqual(["evt_01J7A9R5VKM4N5P6R7S8T9V0B6"])
  })

  it("falls back to onEvent for other types", async () => {
    const seen: Event[] = []
    const POST = createWebhookHandler({ secret: v.secret, tolerance, onEvent: (e) => void seen.push(e) })
    expect((await POST(webhookRequest(v.body, v.header))).status).toBe(200)
    expect(seen[0]?.type).toBe("payment.succeeded")
  })

  it("answers 400 for a bad signature, missing header or tampered body", async () => {
    const POST = createWebhookHandler({ secret: v.secret, tolerance, onEvent: () => undefined })
    expect((await POST(webhookRequest(v.body, null))).status).toBe(400)
    expect((await POST(webhookRequest(v.tamperedBody, v.header))).status).toBe(400)
    expect((await POST(webhookRequest(v.body, `t=${v.timestamp},v1=${"0".repeat(64)}`))).status).toBe(400)
    const wrongSecret = createWebhookHandler({
      secret: "paysafe_webhook_test_other",
      tolerance,
      onEvent: () => undefined,
    })
    expect((await wrongSecret(webhookRequest(v.body, v.header))).status).toBe(400)
  })

  it("rejects stale deliveries with the default tolerance", async () => {
    const POST = createWebhookHandler({ secret: v.secret, onEvent: () => undefined })
    expect((await POST(webhookRequest(v.body, v.header))).status).toBe(400)
  })

  it("answers 405 for non-POST, 413 for oversized bodies and 500 when a handler throws", async () => {
    const POST = createWebhookHandler({
      secret: v.secret,
      tolerance,
      maxBodyBytes: 100,
      onEvent: () => {
        throw new Error("boom")
      },
      onError: () => undefined,
    })
    expect((await POST(webhookRequest(v.body, v.header, "GET"))).status).toBe(405)
    expect((await POST(webhookRequest(v.body, v.header))).status).toBe(413)
    const small = createWebhookHandler({
      secret: v.secret,
      tolerance,
      onEvent: () => {
        throw new Error("boom")
      },
      onError: () => undefined,
    })
    expect((await small(webhookRequest(v.body, v.header))).status).toBe(500)
  })

  it("skips duplicates through dedupe", async () => {
    const seen = new Set<string>()
    let calls = 0
    const POST = createWebhookHandler({
      secret: v.secret,
      tolerance,
      dedupe: (id) => {
        const dup = seen.has(id)
        seen.add(id)
        return dup
      },
      onEvent: () => void calls++,
    })
    expect((await POST(webhookRequest(v.body, v.header))).status).toBe(200)
    const second = await POST(webhookRequest(v.body, v.header))
    expect(second.status).toBe(200)
    expect(await second.text()).toBe("duplicate")
    expect(calls).toBe(1)
  })

  it("reads the secret from the environment", async () => {
    process.env["PAYSAFE_WEBHOOK_SECRET"] = v.secret
    try {
      const POST = createWebhookHandler({ tolerance, onEvent: () => undefined })
      expect((await POST(webhookRequest(v.body, v.header))).status).toBe(200)
    } finally {
      delete process.env["PAYSAFE_WEBHOOK_SECRET"]
    }
    const unset = createWebhookHandler({ tolerance, onEvent: () => undefined })
    await expect(unset(webhookRequest(v.body, v.header))).rejects.toThrow(/secret is not configured/)
  })
})

describe("createPagesWebhookHandler (Pages Router)", () => {
  function fakeReq(
    body: string,
    header: string | undefined,
  ): Parameters<ReturnType<typeof createPagesWebhookHandler>>[0] {
    const listeners: Record<string, Array<(...args: never[]) => void>> = {}
    const req = {
      method: "POST",
      headers: { "content-type": "application/json", ...(header ? { "paysafe-signature": header } : {}) },
      on(event: string, listener: (...args: never[]) => void) {
        ;(listeners[event] ??= []).push(listener)
        if (event === "end") {
          queueMicrotask(() => {
            for (const l of listeners["data"] ?? []) (l as (c: Buffer) => void)(Buffer.from(body, "utf8"))
            for (const l of listeners["end"] ?? []) l()
          })
        }
        return req
      },
    }
    return req
  }
  function fakeRes(): {
    status: number
    body: string
    res: Parameters<ReturnType<typeof createPagesWebhookHandler>>[1]
  } {
    const out = { status: 0, body: "" }
    const res = {
      status(code: number) {
        out.status = code
        return res
      },
      setHeader() {
        return res
      },
      send(body: string) {
        out.body = body
      },
    }
    return {
      ...out,
      res,
      get status() {
        return out.status
      },
      get body() {
        return out.body
      },
    }
  }

  it("verifies the raw body and answers through res", async () => {
    const handler = createPagesWebhookHandler({ secret: v.secret, tolerance, onEvent: () => undefined })
    const ok = fakeRes()
    await handler(fakeReq(v.body, v.header), ok.res)
    expect(ok.status).toBe(200)
    const bad = fakeRes()
    await handler(fakeReq(v.tamperedBody, v.header), bad.res)
    expect(bad.status).toBe(400)
    expect(pagesWebhookConfig).toEqual({ api: { bodyParser: false } })
  })
})
