import type { Request, Response, NextFunction } from "express"
import { redis, keys } from "../db/redis"

interface RateLimitOptions {
  windowMs: number    // window in milliseconds
  max: number         // max requests per window
  keyFn?: (req: Request) => string
}

export function rateLimit(opts: RateLimitOptions) {
  const windowSeconds = Math.ceil(opts.windowMs / 1000)

  return async (req: Request, res: Response, next: NextFunction) => {
    const ip = (req.headers["x-forwarded-for"] as string)?.split(",")[0] ?? req.ip ?? "unknown"
    const key = opts.keyFn ? opts.keyFn(req) : keys.rateLimitApi(ip)

    // Atomic increment + set expiry on first request
    const count = await redis.incr(key)
    if (count === 1) {
      await redis.expire(key, windowSeconds)
    }

    const remaining = Math.max(0, opts.max - count)
    res.setHeader("X-RateLimit-Limit", opts.max)
    res.setHeader("X-RateLimit-Remaining", remaining)

    if (count > opts.max) {
      return res.status(429).json({
        success: false,
        error: "Too many requests — please try again later",
      })
    }

    next()
  }
}

// Pre-configured limiters
export const authRateLimit = rateLimit({
  windowMs: 60_000,  // 1 minute
  max: 5,            // 5 magic link requests per minute per IP
  keyFn: (req) => {
    const ip = (req.headers["x-forwarded-for"] as string)?.split(",")[0] ?? req.ip ?? "unknown"
    return keys.rateLimitAuth(ip)
  },
})

export const apiRateLimit = rateLimit({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 60_000,
  max: Number(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,
})
