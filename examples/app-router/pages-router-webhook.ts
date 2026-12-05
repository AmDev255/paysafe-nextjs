// Pages Router variant: copy this file to pages/api/paysafe/webhook.ts in a Pages Router project.
import { createPagesWebhookHandler, pagesWebhookConfig } from "paysafe-tz-nextjs"

export const config = pagesWebhookConfig

export default createPagesWebhookHandler({
  handlers: {
    "payment.succeeded": async (event) => {
      console.log(`paid ${String(event.data.object["id"])}`)
    },
  },
})
