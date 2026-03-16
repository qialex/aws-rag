import crypto from "crypto"
import jwt from "jsonwebtoken"
import { v4 as uuidv4 } from "uuid"
import { redis, keys } from "../db/redis"
import { query, queryOne } from "../db/postgres"
import { emailService } from "./email.service"
import type { User, TokenPair, JWTPayload } from "@myapp/types"

const MAGIC_LINK_TTL = Number(process.env.MAGIC_LINK_EXPIRES_SECONDS) || 900  // 15 min
const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60                                  // 7 days

export const authService = {
  // ─── Magic Link ────────────────────────────────────────────────────────────

  async sendMagicLink(email: string, ip: string): Promise<void> {
    // Generate cryptographically secure token
    const token = crypto.randomBytes(32).toString("hex")

    // Store in Redis — auto-expires, no DB needed
    await redis.setex(
      keys.magicLink(token),
      MAGIC_LINK_TTL,
      JSON.stringify({ email, ip, createdAt: Date.now() })
    )

    const link = `${process.env.APP_URL}/auth/verify?token=${token}`
    await emailService.sendMagicLink(email, link)
  },

  async verifyMagicLink(token: string): Promise<TokenPair> {
    // getdel — atomic get + delete, prevents double-use race condition
    const raw = await redis.getdel(keys.magicLink(token))
    if (!raw) throw new Error("Invalid or expired magic link")

    const { email } = JSON.parse(raw) as { email: string; ip: string }

    // Upsert user — create on first login
    let user = await queryOne<User>(
      "SELECT * FROM users WHERE email = $1",
      [email]
    )
    if (!user) {
      const rows = await query<User>(
        "INSERT INTO users (email) VALUES ($1) RETURNING *",
        [email]
      )
      user = rows[0]!
    }

    return authService.issueTokens(user)
  },

  // ─── Tokens ────────────────────────────────────────────────────────────────

  async issueTokens(user: User): Promise<TokenPair> {
    // Short-lived JWT — stateless, validated on every request
    const accessToken = jwt.sign(
      { sub: user.id, email: user.email, role: user.role } satisfies Omit<JWTPayload, "iat" | "exp">,
      process.env.JWT_SECRET!,
      { expiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? "15m" }
    )

    // Long-lived refresh token — stored server-side so it can be revoked
    const tokenId = uuidv4()
    const refreshToken = `${user.id}:${tokenId}`

    await redis.setex(
      keys.refreshToken(user.id, tokenId),
      REFRESH_TTL_SECONDS,
      JSON.stringify({ userId: user.id, tokenId, createdAt: Date.now() })
    )

    // Track all active sessions for this user
    await redis.sadd(keys.userSessions(user.id), tokenId)
    await redis.expire(keys.userSessions(user.id), REFRESH_TTL_SECONDS)

    return { accessToken, refreshToken }
  },

  async refreshAccessToken(refreshToken: string): Promise<TokenPair> {
    const [userId, tokenId] = refreshToken.split(":")
    if (!userId || !tokenId) throw new Error("Invalid refresh token")

    const stored = await redis.get(keys.refreshToken(userId, tokenId))
    if (!stored) throw new Error("Refresh token not found or expired")

    const user = await queryOne<User>(
      "SELECT * FROM users WHERE id = $1",
      [userId]
    )
    if (!user) throw new Error("User not found")

    // Rotate — delete old, issue new (prevents replay attacks)
    await redis.del(keys.refreshToken(userId, tokenId))
    await redis.srem(keys.userSessions(userId), tokenId)

    return authService.issueTokens(user)
  },

  async logout(userId: string, tokenId: string): Promise<void> {
    await redis.del(keys.refreshToken(userId, tokenId))
    await redis.srem(keys.userSessions(userId), tokenId)
  },

  async logoutAllDevices(userId: string): Promise<void> {
    // Wipe every session for this user instantly
    const sessionIds = await redis.smembers(keys.userSessions(userId))
    const pipeline = redis.pipeline()
    for (const id of sessionIds) {
      pipeline.del(keys.refreshToken(userId, id))
    }
    pipeline.del(keys.userSessions(userId))
    await pipeline.exec()
  },
}
