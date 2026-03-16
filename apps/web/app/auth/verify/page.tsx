"use client"
import { useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { api } from "../../lib/api"

export default function VerifyPage() {
  const router = useRouter()
  const params = useSearchParams()
  const [status, setStatus] = useState<"verifying" | "success" | "error">("verifying")
  const [error, setError] = useState("")

  useEffect(() => {
    const token = params.get("token")
    if (!token) {
      setError("Missing token")
      setStatus("error")
      return
    }

    api.auth.verify(token).then((res) => {
      if (res.success) {
        setStatus("success")
        // Small delay so user sees success state before redirect
        setTimeout(() => router.replace("/dashboard"), 800)
      } else {
        setError(res.error ?? "Invalid or expired link")
        setStatus("error")
      }
    }).catch(() => {
      setError("Network error")
      setStatus("error")
    })
  }, [params, router])

  return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ textAlign: "center" }}>
        {status === "verifying" && <p>Signing you in…</p>}
        {status === "success"   && <p>✓ Signed in — redirecting…</p>}
        {status === "error"     && (
          <>
            <p style={{ color: "#e00" }}>⚠ {error}</p>
            <a href="/login" style={{ color: "#0070f3" }}>Request a new link</a>
          </>
        )}
      </div>
    </main>
  )
}
