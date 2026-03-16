import Redis from "ioredis"

export const redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
  lazyConnect: true,
})

redis.on("error", (err) => console.error("Redis error:", err))

// Key helpers — consistent namespacing across the codebase
export const keys = {
  magicLink: (token: string) => `magic:${token}`,
  refreshToken: (userId: string, tokenId: string) => `refresh:${userId}:${tokenId}`,
  rateLimitAuth: (ip: string) => `rl:auth:${ip}`,
  rateLimitApi: (ip: string) => `rl:api:${ip}`,
  userSessions: (userId: string) => `sessions:${userId}`,
}
