"use client"
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from "react"
import { api, setAccessToken, clearAccessToken } from "../lib/api"
import type { User } from "@myapp/types"

interface AuthState {
  user: User | null
  loading: boolean
  logout: () => Promise<void>
  logoutAll: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  // On mount — try to refresh token using httpOnly cookie
  // This restores session on page reload without storing token in localStorage
  useEffect(() => {
    async function restoreSession() {
      try {
        const res = await fetch("/api/auth/refresh", {
          method: "POST",
          credentials: "include",
        })

        if (res.ok) {
          const data = await res.json()
          setAccessToken(data.data.accessToken)

          const meRes = await api.auth.me()
          if (meRes.success) setUser(meRes.data)
        }
      } catch {
        // No valid session — user needs to log in
      } finally {
        setLoading(false)
      }
    }

    restoreSession()
  }, [])

  const logout = useCallback(async () => {
    await api.auth.logout()
    clearAccessToken()
    setUser(null)
    window.location.href = "/login"
  }, [])

  const logoutAll = useCallback(async () => {
    await fetch("/api/auth/logout-all", {
      method: "POST",
      credentials: "include",
      headers: { Authorization: `Bearer ${localStorage.getItem("_")}` }, // handled by fetchWithAuth internally
    })
    clearAccessToken()
    setUser(null)
    window.location.href = "/login"
  }, [])

  return (
    <AuthContext.Provider value={{ user, loading, logout, logoutAll }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>")
  return ctx
}
