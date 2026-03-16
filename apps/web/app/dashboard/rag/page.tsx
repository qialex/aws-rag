"use client"
import { useState } from "react"
import { api } from "../../lib/api"
import type { RAGResult } from "@myapp/types"

export default function RAGPage() {
  const [query, setQuery] = useState("")
  const [result, setResult] = useState<RAGResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  async function handleQuery(e: React.FormEvent) {
    e.preventDefault()
    if (!query.trim()) return

    setLoading(true)
    setError("")
    setResult(null)

    try {
      const res = await api.rag.query(query)
      if (res.success) setResult(res.data)
      else setError(res.error ?? "Query failed")
    } catch {
      setError("Network error")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={styles.container}>
      <h1 style={styles.title}>Ask your documents</h1>
      <p style={styles.subtitle}>Ask anything — answers are grounded in your uploaded PDFs.</p>

      <form onSubmit={handleQuery} style={styles.form}>
        <textarea
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="What does the contract say about termination?"
          rows={3}
          style={styles.textarea}
        />
        <button type="submit" disabled={loading || !query.trim()} style={styles.button}>
          {loading ? "Searching…" : "Ask"}
        </button>
      </form>

      {error && <p style={styles.error}>{error}</p>}

      {result && (
        <div style={styles.result}>
          <div style={styles.answer}>
            <h2 style={styles.answerTitle}>Answer</h2>
            <p style={styles.answerText}>{result.answer}</p>
          </div>

          {result.sources.length > 0 && (
            <div style={styles.sources}>
              <h3 style={styles.sourcesTitle}>Sources ({result.sources.length})</h3>
              {result.sources.map((source, i) => (
                <div key={i} style={styles.source}>
                  <div style={styles.sourceHeader}>
                    <span style={styles.sourceFile}>📄 {source.filename}</span>
                    <span style={styles.sourceScore}>
                      {Math.round(source.score * 100)}% match
                    </span>
                  </div>
                  <p style={styles.sourceExcerpt}>{source.excerpt}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: { maxWidth: "720px", margin: "0 auto", padding: "32px 16px" },
  title: { fontSize: "28px", fontWeight: 700, marginBottom: "8px" },
  subtitle: { color: "#666", marginBottom: "24px" },
  form: { display: "flex", flexDirection: "column", gap: "12px" },
  textarea: { padding: "12px", borderRadius: "8px", border: "1px solid #ddd", fontSize: "16px", resize: "vertical", fontFamily: "inherit" },
  button: { padding: "12px 24px", borderRadius: "8px", background: "#0070f3", color: "white", border: "none", fontSize: "16px", fontWeight: 600, cursor: "pointer", alignSelf: "flex-start" },
  error: { color: "#e00", marginTop: "12px" },
  result: { marginTop: "32px" },
  answer: { background: "#f0f7ff", borderRadius: "10px", padding: "20px", marginBottom: "20px" },
  answerTitle: { fontSize: "16px", fontWeight: 700, marginBottom: "8px", color: "#0070f3" },
  answerText: { lineHeight: 1.7, margin: 0 },
  sources: { borderTop: "1px solid #eee", paddingTop: "20px" },
  sourcesTitle: { fontSize: "14px", fontWeight: 700, color: "#888", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "12px" },
  source: { background: "#fafafa", borderRadius: "8px", padding: "14px", marginBottom: "10px", border: "1px solid #eee" },
  sourceHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" },
  sourceFile: { fontWeight: 600, fontSize: "14px" },
  sourceScore: { fontSize: "12px", color: "#888", background: "#eee", padding: "2px 8px", borderRadius: "12px" },
  sourceExcerpt: { fontSize: "13px", color: "#555", lineHeight: 1.6, margin: 0 },
}
