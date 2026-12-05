import { redirect } from "next/navigation"
import { startPayment } from "./checkout/actions"

export default function Home() {
  async function pay(formData: FormData) {
    "use server"
    const phone = String(formData.get("phone") ?? "")
    const orderId = `order-${Date.now()}`
    const payment = await startPayment(orderId, phone, 10000)
    redirect(`/checkout/${payment.id}`)
  }

  return (
    <main>
      <h1>Pay TZS 10,000</h1>
      <form action={pay}>
        <label>
          Mobile money number
          <input
            name="phone"
            defaultValue="+255712340000"
            pattern="\+255\d{9}"
            required
            style={{ display: "block", width: "100%" }}
          />
        </label>
        <p style={{ fontSize: 12 }}>Sandbox: a number ending in 0000 succeeds, 1111 is declined, 4444 expires.</p>
        <button type="submit">Pay</button>
      </form>
    </main>
  )
}
