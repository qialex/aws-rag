"use client"
import { useState } from "react"
import { api } from "../lib/api"

export default function LoginPage() {
  const [email, setEmail] = useState("")
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError("")

    try {
      const res = await api.auth.requestMagicLink(email)
      if (res.success) setSent(true)
      else setError(res.error ?? "Something went wrong")
    } catch {
      setError("Network error — please try again")
    } finally {
      setLoading(false)
    }
  }

  if (sent) {
    return (
      <main style={styles.container}>
        <div style={styles.card}>
          <h1 style={styles.title}>Check your email</h1>
          <p style={styles.subtitle}>
            We sent a login link to <strong>{email}</strong>.
            It expires in 15 minutes and can only be used once.
          </p>
          <button style={styles.linkBtn} onClick={() => setSent(false)}>
            Use a different email
          </button>
        </div>
      </main>
    )
  }

  return (
    <main style={styles.container}>
      <div style={styles.card}>
        <h1 style={styles.title}>Sign in</h1>
        <p style={styles.subtitle}>No password needed — we'll email you a link.</p>

        <form onSubmit={handleSubmit} style={styles.form}>
          <input
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            style={styles.input}
          />
          {error && <p style={styles.error}>{error}</p>}
          <button type="submit" disabled={loading} style={styles.button}>
            {loading ? "Sending…" : "Send magic link"}
          </button>
        </form>
      </div>
    </main>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: { minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#f5f5f5" },
  card: { background: "white", padding: "40px", borderRadius: "12px", width: "100%", maxWidth: "400px", boxShadow: "0 2px 8px rgba(0,0,0,0.08)" },
  title: { fontSize: "24px", fontWeight: 700, marginBottom: "8px" },
  subtitle: { color: "#666", marginBottom: "24px", lineHeight: 1.5 },
  form: { display: "flex", flexDirection: "column", gap: "12px" },
  input: { padding: "12px", borderRadius: "8px", border: "1px solid #ddd", fontSize: "16px", outline: "none" },
  button: { padding: "12px", borderRadius: "8px", background: "#0070f3", color: "white", border: "none", fontSize: "16px", cursor: "pointer", fontWeight: 600 },
  error: { color: "#e00", fontSize: "14px", margin: 0 },
  linkBtn: { background: "none", border: "none", color: "#0070f3", cursor: "pointer", fontSize: "14px", marginTop: "8px" },
}
