"use client"
import { useState, useEffect, useRef } from "react"
import { api } from "../../lib/api"
import type { Document } from "@myapp/types"

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<Document[]>([])
  const [uploading, setUploading] = useState(false)
  const [loading, setLoading] = useState(true)
  const fileRef = useRef<HTMLInputElement>(null)

  async function loadDocuments() {
    const res = await api.documents.list()
    if (res.success) setDocuments(res.data.items)
    setLoading(false)
  }

  useEffect(() => { loadDocuments() }, [])

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    setUploading(true)
    const res = await api.documents.upload(file)
    if (res.success) {
      setDocuments((prev) => [res.data, ...prev])
    }
    setUploading(false)
    if (fileRef.current) fileRef.current.value = ""
  }

  async function handleDelete(id: string) {
    await api.documents.delete(id)
    setDocuments((prev) => prev.filter((d) => d.id !== id))
  }

  const statusColor = (status: Document["status"]) =>
    ({ pending: "#f90", processing: "#07f", ready: "#0a0", failed: "#e00" }[status])

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h1 style={styles.title}>Documents</h1>
        <div>
          <input
            ref={fileRef}
            type="file"
            accept=".pdf"
            onChange={handleUpload}
            style={{ display: "none" }}
            id="file-upload"
          />
          <label htmlFor="file-upload" style={styles.uploadBtn}>
            {uploading ? "Uploading…" : "+ Upload PDF"}
          </label>
        </div>
      </div>

      {loading && <p>Loading…</p>}

      {!loading && documents.length === 0 && (
        <div style={styles.empty}>
          <p>No documents yet. Upload a PDF to get started.</p>
        </div>
      )}

      <div style={styles.list}>
        {documents.map((doc) => (
          <div key={doc.id} style={styles.row}>
            <div style={styles.docInfo}>
              <span style={styles.docName}>📄 {doc.filename}</span>
              <span style={{ ...styles.status, color: statusColor(doc.status) }}>
                {doc.status}
                {doc.status === "ready" && doc.chunkCount && ` · ${doc.chunkCount} chunks`}
              </span>
            </div>
            <div style={styles.actions}>
              <span style={styles.date}>
                {new Date(doc.createdAt).toLocaleDateString()}
              </span>
              <button
                onClick={() => handleDelete(doc.id)}
                style={styles.deleteBtn}
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: { maxWidth: "720px", margin: "0 auto", padding: "32px 16px" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px" },
  title: { fontSize: "28px", fontWeight: 700 },
  uploadBtn: { padding: "10px 20px", background: "#0070f3", color: "white", borderRadius: "8px", cursor: "pointer", fontWeight: 600, fontSize: "14px" },
  empty: { textAlign: "center", padding: "60px 0", color: "#888" },
  list: { display: "flex", flexDirection: "column", gap: "10px" },
  row: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px", background: "white", borderRadius: "10px", border: "1px solid #eee" },
  docInfo: { display: "flex", flexDirection: "column", gap: "4px" },
  docName: { fontWeight: 600, fontSize: "15px" },
  status: { fontSize: "12px", fontWeight: 500 },
  actions: { display: "flex", alignItems: "center", gap: "12px" },
  date: { fontSize: "13px", color: "#999" },
  deleteBtn: { padding: "6px 12px", borderRadius: "6px", border: "1px solid #eee", background: "white", cursor: "pointer", color: "#e00", fontSize: "13px" },
}
