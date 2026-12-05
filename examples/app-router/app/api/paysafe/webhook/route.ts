import { createWebhookHandler } from "paysafe-tz-nextjs"

const seen = new Set<string>() // replace with your database in production

export const POST = createWebhookHandler({
  dedupe: (eventId) => {
    const duplicate = seen.has(eventId)
    seen.add(eventId)
    return duplicate
  },
  handlers: {
    "payment.succeeded": async (event) => {
      const payment = event.data.object
      console.log(`order ${String(payment["reference"])} paid by ${String(payment["id"])}`)
      // Mark the order as paid and trigger fulfilment.
    },
    "payment.failed": async (event) => {
      console.log(`payment ${String(event.data.object["id"])} failed`)
    },
  },
})
