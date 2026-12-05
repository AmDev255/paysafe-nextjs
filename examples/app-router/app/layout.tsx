import type { ReactNode } from "react"

export const metadata = { title: "PaySafe checkout example" }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", maxWidth: 480, margin: "40px auto", padding: 16 }}>
        {children}
      </body>
    </html>
  )
}
