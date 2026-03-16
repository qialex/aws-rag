// Singleton API client
// - Stores access token in memory (never localStorage)
// - Automatically refreshes expired tokens using httpOnly refresh cookie
// - All requests go through /api/* proxy to avoid CORS

let accessToken: string | null = null

export function setAccessToken(token: string) {
  accessToken = token
}

export function clearAccessToken() {
  accessToken = null
}

async function fetchWithAuth(url: string, options: RequestInit = {}): Promise<Response> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  }

  if (accessToken) {
    headers["Authorization"] = `Bearer ${accessToken}`
  }

  let response = await fetch(url, {
    ...options,
    headers,
    credentials: "include",      // send httpOnly cookies
  })

  // Access token expired — try refreshing via cookie
  if (response.status === 401 && accessToken) {
    const refreshed = await fetch("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
    })

    if (refreshed.ok) {
      const data = await refreshed.json()
      setAccessToken(data.data.accessToken)
      headers["Authorization"] = `Bearer ${data.data.accessToken}`

      // Retry original request
      response = await fetch(url, { ...options, headers, credentials: "include" })
    } else {
      // Refresh failed — user must log in again
      clearAccessToken()
      window.location.href = "/login"
    }
  }

  return response
}

// Auth
export const api = {
  auth: {
    async requestMagicLink(email: string) {
      const res = await fetch("/api/auth/magic-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      })
      return res.json()
    },

    async verify(token: string) {
      const res = await fetch(`/api/auth/verify?token=${token}`, {
        credentials: "include",
      })
      const data = await res.json()
      if (data.success && data.data?.accessToken) {
        setAccessToken(data.data.accessToken)
      }
      return data
    },

    async logout() {
      await fetchWithAuth("/api/auth/logout", { method: "POST" })
      clearAccessToken()
    },

    async me() {
      const res = await fetchWithAuth("/api/auth/me")
      return res.json()
    },
  },

  documents: {
    async upload(file: File) {
      const form = new FormData()
      form.append("file", file)
      const res = await fetchWithAuth("/api/documents", {
        method: "POST",
        body: form,
        headers: { Authorization: `Bearer ${accessToken}` },  // no Content-Type — let browser set boundary
      })
      return res.json()
    },

    async list(page = 1, pageSize = 20) {
      const res = await fetchWithAuth(`/api/documents?page=${page}&pageSize=${pageSize}`)
      return res.json()
    },

    async delete(id: string) {
      const res = await fetchWithAuth(`/api/documents/${id}`, { method: "DELETE" })
      return res.json()
    },

    async downloadUrl(id: string) {
      const res = await fetchWithAuth(`/api/documents/${id}/download`)
      return res.json()
    },
  },

  rag: {
    async query(query: string, documentIds?: string[]) {
      const res = await fetchWithAuth("/api/rag/query", {
        method: "POST",
        body: JSON.stringify({ query, documentIds, topK: 5 }),
      })
      return res.json()
    },
  },
}
