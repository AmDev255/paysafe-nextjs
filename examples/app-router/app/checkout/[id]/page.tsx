import { StatusPoller } from "./status-poller"

export default async function CheckoutStatus({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <main>
      <h1>Confirm on your phone</h1>
      <p>Enter your PIN when the prompt appears. This page updates automatically.</p>
      <StatusPoller paymentId={id} />
    </main>
  )
}
