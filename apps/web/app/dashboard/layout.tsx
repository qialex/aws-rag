"use client"
import { useEffect } from "react"
import { useRouter, usePathname } from "next/navigation"
import Link from "next/link"
import { useAuth } from "../context/auth"

const navItems = [
  { href: "/dashboard/documents", label: "📄 Documents" },
  { href: "/dashboard/rag",       label: "💬 Ask AI" },
]

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth()
  const router = useRouter()
  const pathname = usePathname()

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login")
    }
  }, [user, loading, router])

  if (loading) {
    return (
      <div style={styles.loadingScreen}>
        <p>Loading…</p>
      </div>
    )
  }

  if (!user) return null  // redirecting

  return (
    <div style={styles.shell}>
      {/* Sidebar */}
      <aside style={styles.sidebar}>
        <div style={styles.brand}>MyApp</div>

        <nav style={styles.nav}>
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              style={{
                ...styles.navItem,
                ...(pathname === item.href ? styles.navItemActive : {}),
              }}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div style={styles.sidebarFooter}>
          <span style={styles.email}>{user.email}</span>
          <button onClick={logout} style={styles.logoutBtn}>
            Sign out
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main style={styles.main}>
        {children}
      </main>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  loadingScreen: {
    minHeight: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  shell: {
    display: "flex",
    minHeight: "100vh",
  },
  sidebar: {
    width: "220px",
    background: "white",
    borderRight: "1px solid #eee",
    display: "flex",
    flexDirection: "column",
    padding: "24px 0",
    position: "fixed",
    top: 0,
    left: 0,
    bottom: 0,
  },
  brand: {
    fontSize: "18px",
    fontWeight: 800,
    padding: "0 20px 24px",
    borderBottom: "1px solid #eee",
    marginBottom: "16px",
  },
  nav: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    padding: "0 12px",
    flex: 1,
  },
  navItem: {
    display: "block",
    padding: "10px 12px",
    borderRadius: "8px",
    color: "#444",
    fontSize: "14px",
    fontWeight: 500,
    transition: "background 0.1s",
  },
  navItemActive: {
    background: "#f0f7ff",
    color: "#0070f3",
  },
  sidebarFooter: {
    padding: "16px 20px",
    borderTop: "1px solid #eee",
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  },
  email: {
    fontSize: "12px",
    color: "#888",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  logoutBtn: {
    background: "none",
    border: "1px solid #eee",
    borderRadius: "6px",
    padding: "6px 12px",
    fontSize: "13px",
    cursor: "pointer",
    color: "#555",
    textAlign: "left",
  },
  main: {
    marginLeft: "220px",
    flex: 1,
    minHeight: "100vh",
    background: "#f5f5f5",
  },
}
