"use client"

import { useEffect, useState } from "react"

interface PublicStatus {
  id: string
  status: string
  amount: number
  currency: string
  failure_code: string | null
  terminal: boolean
}

export function StatusPoller({ paymentId }: { paymentId: string }) {
  const [status, setStatus] = useState<PublicStatus | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      try {
        const response = await fetch(`/api/paysafe/payments/${encodeURIComponent(paymentId)}`, { cache: "no-store" })
        if (!response.ok) throw new Error(`status ${response.status}`)
        const next = (await response.json()) as PublicStatus
        if (stopped) return
        setStatus(next)
        if (!next.terminal) timer = setTimeout(poll, 2000)
      } catch (e) {
        if (!stopped) setError(e instanceof Error ? e.message : "unknown error")
      }
    }
    void poll()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [paymentId])

  if (error) return <p>Could not read the payment status ({error}).</p>
  if (!status) return <p>Checking…</p>
  if (status.status === "succeeded") return <p>Paid TZS {status.amount}. Thank you.</p>
  if (status.terminal) return <p>Not paid: {status.failure_code ?? status.status}.</p>
  return <p>Waiting… ({status.status})</p>
}
