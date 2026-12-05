import { constructEvent, SIGNATURE_HEADER, SignatureVerificationError, type Event, type EventType } from "paysafe-tz"

export type EventHandler<T = Record<string, unknown>> = (event: Event<T>) => void | Promise<void>

export interface WebhookHandlerOptions {
  /** Endpoint secret(s). Defaults to PAYSAFE_WEBHOOK_SECRET; several secrets cover your own rotation. */
  secret?: string | string[]
  /** Called for every verified event. */
  onEvent?: EventHandler
  /** Typed per-event handlers; unknown types fall through to onEvent. */
  handlers?: Partial<Record<EventType, EventHandler>>
  /** Return true when the event id was already processed; the handler then answers 200 without calling handlers. */
  dedupe?: (eventId: string) => boolean | Promise<boolean>
  /** Called when a handler throws. Default: log and answer 500 so PaySafe retries. */
  onError?: (error: unknown, event: Event) => void | Promise<void>
  /** Seconds the delivery timestamp may differ from now (default 300). */
  tolerance?: number
  /** Maximum raw body size in bytes (default 1 MiB). */
  maxBodyBytes?: number
}

export const DEFAULT_MAX_BODY_BYTES = 1024 * 1024

function resolveSecret(secret: string | string[] | undefined): string | string[] {
  const value = secret ?? process.env["PAYSAFE_WEBHOOK_SECRET"]
  if (value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) {
    throw new Error("PaySafe webhook secret is not configured (set PAYSAFE_WEBHOOK_SECRET or pass secret)")
  }
  return value
}

async function dispatch(event: Event, options: WebhookHandlerOptions): Promise<Response> {
  if (options.dedupe && (await options.dedupe(event.id))) return new Response("duplicate", { status: 200 })
  try {
    const specific = options.handlers?.[event.type as EventType]
    if (specific) await specific(event)
    else if (options.onEvent) await options.onEvent(event)
  } catch (error) {
    if (options.onError) await options.onError(error, event)
    else console.error(`paysafe webhook handler failed for ${event.id}`, error)
    return new Response("handler error", { status: 500 })
  }
  return new Response("ok", { status: 200 })
}

/**
 * App Router handler: `export const POST = createWebhookHandler({ handlers: { "payment.succeeded": ... } })`
 * in `app/api/paysafe/webhook/route.ts`. Reads the raw body, verifies the signature, answers 400 on failure.
 */
export function createWebhookHandler(options: WebhookHandlerOptions = {}): (request: Request) => Promise<Response> {
  const maxBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES
  return async (request: Request): Promise<Response> => {
    if (request.method !== "POST")
      return new Response("method not allowed", { status: 405, headers: { Allow: "POST" } })
    const length = Number(request.headers.get("content-length") ?? "0")
    if (length > maxBytes) return new Response("payload too large", { status: 413 })
    const rawBody = Buffer.from(await request.arrayBuffer())
    if (rawBody.byteLength > maxBytes) return new Response("payload too large", { status: 413 })
    let event: Event
    try {
      const verify = options.tolerance !== undefined ? { tolerance: options.tolerance } : undefined
      event = constructEvent(resolveSecret(options.secret), rawBody, request.headers.get(SIGNATURE_HEADER), verify)
    } catch (error) {
      if (error instanceof SignatureVerificationError)
        return new Response(`invalid signature: ${error.reason}`, { status: 400 })
      throw error
    }
    return dispatch(event, options)
  }
}

/** Minimal shapes of Next.js Pages Router request and response objects, so `next` is not imported at runtime. */
export interface PagesRequest {
  method?: string | undefined
  headers: Record<string, string | string[] | undefined>
  on(event: "data", listener: (chunk: Buffer | string) => void): unknown
  on(event: "end", listener: () => void): unknown
  on(event: "error", listener: (error: Error) => void): unknown
}
export interface PagesResponse {
  status(code: number): PagesResponse
  setHeader(name: string, value: string): unknown
  send(body: string): unknown
}

/**
 * Pages Router handler for `pages/api/paysafe/webhook.ts`. Export `config = { api: { bodyParser: false } }`
 * next to it so the raw body is available for signature verification.
 */
export function createPagesWebhookHandler(
  options: WebhookHandlerOptions = {},
): (req: PagesRequest, res: PagesResponse) => Promise<void> {
  const handler = createWebhookHandler(options)
  const maxBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES
  return async (req, res) => {
    const chunks: Buffer[] = []
    let total = 0
    const body = await new Promise<Buffer | null>((resolve, reject) => {
      req.on("data", (chunk) => {
        const buffer = typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk
        total += buffer.byteLength
        if (total <= maxBytes) chunks.push(buffer)
      })
      req.on("end", () => resolve(total > maxBytes ? null : Buffer.concat(chunks)))
      req.on("error", reject)
    })
    if (body === null) {
      res.status(413).send("payload too large")
      return
    }
    const headers = new Headers()
    for (const [name, value] of Object.entries(req.headers)) {
      if (typeof value === "string") headers.set(name, value)
      else if (Array.isArray(value) && value[0] !== undefined) headers.set(name, value[0])
    }
    const response = await handler(
      new Request("http://localhost/paysafe/webhook", {
        method: req.method ?? "POST",
        headers,
        body: new Uint8Array(body),
      }),
    )
    const allow = response.headers.get("Allow")
    if (allow) res.setHeader("Allow", allow)
    res.status(response.status).send(await response.text())
  }
}

export const pagesWebhookConfig = { api: { bodyParser: false } } as const
