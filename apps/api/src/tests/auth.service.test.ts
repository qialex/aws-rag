import { describe, it, expect, vi, beforeEach } from "vitest"
import { authService } from "../services/auth.service"
import { redis, keys } from "../db/redis"
import { query, queryOne } from "../db/postgres"
import { emailService } from "../services/email.service"

// Mock all external dependencies
vi.mock("../db/redis", () => ({
  redis: {
    setex: vi.fn(),
    getdel: vi.fn(),
    get: vi.fn(),
    del: vi.fn(),
    sadd: vi.fn(),
    srem: vi.fn(),
    smembers: vi.fn(),
    expire: vi.fn(),
    pipeline: vi.fn(() => ({
      del: vi.fn().mockReturnThis(),
      exec: vi.fn(),
    })),
  },
  keys: {
    magicLink: (t: string) => `magic:${t}`,
    refreshToken: (u: string, i: string) => `refresh:${u}:${i}`,
    rateLimitAuth: (ip: string) => `rl:auth:${ip}`,
    rateLimitApi: (ip: string) => `rl:api:${ip}`,
    userSessions: (u: string) => `sessions:${u}`,
  },
}))

vi.mock("../db/postgres", () => ({
  query: vi.fn(),
  queryOne: vi.fn(),
}))

vi.mock("../services/email.service", () => ({
  emailService: { sendMagicLink: vi.fn() },
}))

vi.mock("uuid", () => ({ v4: () => "test-token-id" }))

const mockUser = {
  id: "user-123",
  email: "alex@example.com",
  role: "user" as const,
  createdAt: new Date(),
  updatedAt: new Date(),
}

describe("authService", () => {
  beforeEach(() => vi.clearAllMocks())

  // ─── Magic Link ─────────────────────────────────────────────────────────────

  describe("sendMagicLink", () => {
    it("stores token in Redis with correct TTL and sends email", async () => {
      vi.mocked(redis.setex).mockResolvedValue("OK")
      vi.mocked(emailService.sendMagicLink).mockResolvedValue(undefined)

      await authService.sendMagicLink("alex@example.com", "127.0.0.1")

      expect(redis.setex).toHaveBeenCalledWith(
        expect.stringMatching(/^magic:/),
        900,
        expect.stringContaining("alex@example.com")
      )
      expect(emailService.sendMagicLink).toHaveBeenCalledWith(
        "alex@example.com",
        expect.stringContaining("/auth/verify?token=")
      )
    })
  })

  describe("verifyMagicLink", () => {
    it("creates new user on first login", async () => {
      vi.mocked(redis.getdel).mockResolvedValue(
        JSON.stringify({ email: "new@example.com", ip: "127.0.0.1" })
      )
      vi.mocked(queryOne).mockResolvedValue(null)          // user doesn't exist yet
      vi.mocked(query).mockResolvedValue([mockUser])       // INSERT returns user
      vi.mocked(redis.setex).mockResolvedValue("OK")
      vi.mocked(redis.sadd).mockResolvedValue(1)
      vi.mocked(redis.expire).mockResolvedValue(1)

      const tokens = await authService.verifyMagicLink("valid-token")

      expect(tokens).toHaveProperty("accessToken")
      expect(tokens).toHaveProperty("refreshToken")
      expect(query).toHaveBeenCalledWith(
        expect.stringContaining("INSERT INTO users"),
        expect.arrayContaining(["new@example.com"])
      )
    })

    it("reuses existing user on subsequent login", async () => {
      vi.mocked(redis.getdel).mockResolvedValue(
        JSON.stringify({ email: mockUser.email, ip: "127.0.0.1" })
      )
      vi.mocked(queryOne).mockResolvedValue(mockUser)      // user exists
      vi.mocked(redis.setex).mockResolvedValue("OK")
      vi.mocked(redis.sadd).mockResolvedValue(1)
      vi.mocked(redis.expire).mockResolvedValue(1)

      const tokens = await authService.verifyMagicLink("valid-token")

      expect(tokens).toHaveProperty("accessToken")
      expect(query).not.toHaveBeenCalledWith(
        expect.stringContaining("INSERT INTO users"),
        expect.anything()
      )
    })

    it("throws on invalid or expired token", async () => {
      vi.mocked(redis.getdel).mockResolvedValue(null)      // token not in Redis

      await expect(authService.verifyMagicLink("bad-token"))
        .rejects.toThrow("Invalid or expired magic link")
    })

    it("token is consumed — cannot be used twice", async () => {
      // getdel returns value first time, null second time (already deleted)
      vi.mocked(redis.getdel)
        .mockResolvedValueOnce(JSON.stringify({ email: mockUser.email }))
        .mockResolvedValueOnce(null)

      vi.mocked(queryOne).mockResolvedValue(mockUser)
      vi.mocked(redis.setex).mockResolvedValue("OK")
      vi.mocked(redis.sadd).mockResolvedValue(1)
      vi.mocked(redis.expire).mockResolvedValue(1)

      await authService.verifyMagicLink("one-time-token")

      await expect(authService.verifyMagicLink("one-time-token"))
        .rejects.toThrow("Invalid or expired magic link")
    })
  })

  // ─── Token Refresh ──────────────────────────────────────────────────────────

  describe("refreshAccessToken", () => {
    it("issues new tokens and deletes old refresh token (rotation)", async () => {
      vi.mocked(redis.get).mockResolvedValue(
        JSON.stringify({ userId: mockUser.id, tokenId: "old-id" })
      )
      vi.mocked(queryOne).mockResolvedValue(mockUser)
      vi.mocked(redis.del).mockResolvedValue(1)
      vi.mocked(redis.srem).mockResolvedValue(1)
      vi.mocked(redis.setex).mockResolvedValue("OK")
      vi.mocked(redis.sadd).mockResolvedValue(1)
      vi.mocked(redis.expire).mockResolvedValue(1)

      const tokens = await authService.refreshAccessToken(`${mockUser.id}:old-id`)

      expect(redis.del).toHaveBeenCalledWith(`refresh:${mockUser.id}:old-id`)
      expect(tokens).toHaveProperty("accessToken")
      expect(tokens).toHaveProperty("refreshToken")
    })

    it("throws on invalid refresh token format", async () => {
      await expect(authService.refreshAccessToken("malformed"))
        .rejects.toThrow("Invalid refresh token")
    })
  })

  // ─── Logout ─────────────────────────────────────────────────────────────────

  describe("logoutAllDevices", () => {
    it("deletes all sessions for a user from Redis", async () => {
      const pipeline = {
        del: vi.fn().mockReturnThis(),
        exec: vi.fn().mockResolvedValue([]),
      }
      vi.mocked(redis.smembers).mockResolvedValue(["session-1", "session-2"])
      vi.mocked(redis.pipeline).mockReturnValue(pipeline as any)

      await authService.logoutAllDevices(mockUser.id)

      expect(pipeline.del).toHaveBeenCalledTimes(3) // 2 sessions + sessions set
      expect(pipeline.exec).toHaveBeenCalled()
    })
  })
})
