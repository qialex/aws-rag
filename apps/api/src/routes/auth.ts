import { Router } from "express"
import { z } from "zod"
import { authService } from "../services/auth.service"
import { requireAuth } from "../middleware/auth"
import { authRateLimit } from "../middleware/rateLimit"
import { query } from "../db/postgres"

export const authRouter = Router()

// POST /auth/magic-link
// Request a magic link — rate limited to 5/min per IP
authRouter.post("/magic-link", authRateLimit, async (req, res) => {
  const { email } = z.object({
    email: z.string().email(),
  }).parse(req.body)

  const ip = (req.headers["x-forwarded-for"] as string)?.split(",")[0] ?? req.ip ?? "unknown"
  await authService.sendMagicLink(email, ip)

  // Always return 200 — never reveal if email exists
  res.json({ success: true, message: "Check your email for a login link" })

  // Audit log (fire and forget)
  query(
    "INSERT INTO audit_log (event, ip_address, metadata) VALUES ($1, $2, $3)",
    ["magic_link_requested", ip, JSON.stringify({ email })]
  ).catch(console.error)
})

// GET /auth/verify?token=...
// Called when user clicks the magic link
authRouter.get("/verify", async (req, res) => {
  const { token } = z.object({
    token: z.string().min(1),
  }).parse(req.query)

  const tokens = await authService.verifyMagicLink(token)

  // Refresh token goes in httpOnly cookie — JS cannot read it
  res.cookie("refreshToken", tokens.refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,   // 7 days in ms
  })

  // Access token returned in body — frontend stores in memory
  res.json({ success: true, data: { accessToken: tokens.accessToken } })
})

// POST /auth/refresh
// Exchange refresh token (from cookie) for new access token
authRouter.post("/refresh", async (req, res) => {
  const refreshToken = req.cookies?.refreshToken as string | undefined
  if (!refreshToken) {
    return res.status(401).json({ success: false, error: "No refresh token" })
  }

  let tokens
  try {
    tokens = await authService.refreshAccessToken(refreshToken)
  } catch {
    res.clearCookie("refreshToken")
    return res.status(401).json({ success: false, error: "Session expired" })
  }

  // Rotate cookie
  res.cookie("refreshToken", tokens.refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  })

  res.json({ success: true, data: { accessToken: tokens.accessToken } })
})

// POST /auth/logout
authRouter.post("/logout", requireAuth, async (req, res) => {
  const refreshToken = req.cookies?.refreshToken as string | undefined
  if (refreshToken) {
    const [userId, tokenId] = refreshToken.split(":")
    if (userId && tokenId) {
      await authService.logout(userId, tokenId)
    }
  }

  res.clearCookie("refreshToken")
  res.json({ success: true })
})

// POST /auth/logout-all — revoke all sessions across all devices
authRouter.post("/logout-all", requireAuth, async (req, res) => {
  await authService.logoutAllDevices(req.user!.sub)
  res.clearCookie("refreshToken")
  res.json({ success: true, message: "Logged out from all devices" })
})

// GET /auth/me
authRouter.get("/me", requireAuth, async (req, res) => {
  res.json({ success: true, data: req.user })
})
