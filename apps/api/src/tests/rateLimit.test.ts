import { describe, it, expect, vi, beforeEach } from "vitest"
import type { Request, Response, NextFunction } from "express"
import { rateLimit } from "../middleware/rateLimit"
import { redis } from "../db/redis"

vi.mock("../db/redis", () => ({
  redis: {
    incr: vi.fn(),
    expire: vi.fn(),
  },
  keys: {
    rateLimitApi: (ip: string) => `rl:api:${ip}`,
    rateLimitAuth: (ip: string) => `rl:auth:${ip}`,
  },
}))

function mockReq(ip = "127.0.0.1"): Partial<Request> {
  return { ip, headers: {}, path: "/test", method: "GET" }
}

function mockRes(): Partial<Response> & { statusCode: number; body: unknown } {
  const res: any = { statusCode: 200, body: null }
  res.setHeader = vi.fn()
  res.status = vi.fn().mockImplementation((code: number) => { res.statusCode = code; return res })
  res.json = vi.fn().mockImplementation((body: unknown) => { res.body = body; return res })
  return res
}

describe("rateLimit middleware", () => {
  const next: NextFunction = vi.fn()

  beforeEach(() => vi.clearAllMocks())

  it("allows request when under the limit", async () => {
    vi.mocked(redis.incr).mockResolvedValue(1)
    vi.mocked(redis.expire).mockResolvedValue(1)

    const middleware = rateLimit({ windowMs: 60_000, max: 10 })
    const req = mockReq()
    const res = mockRes()

    await middleware(req as Request, res as Response, next)

    expect(next).toHaveBeenCalled()
    expect(res.statusCode).toBe(200)
  })

  it("blocks request when over the limit", async () => {
    vi.mocked(redis.incr).mockResolvedValue(11)   // over max of 10
    vi.mocked(redis.expire).mockResolvedValue(1)

    const middleware = rateLimit({ windowMs: 60_000, max: 10 })
    const req = mockReq()
    const res = mockRes()

    await middleware(req as Request, res as Response, next)

    expect(next).not.toHaveBeenCalled()
    expect(res.statusCode).toBe(429)
  })

  it("sets correct rate limit headers", async () => {
    vi.mocked(redis.incr).mockResolvedValue(3)
    vi.mocked(redis.expire).mockResolvedValue(1)

    const middleware = rateLimit({ windowMs: 60_000, max: 10 })
    const req = mockReq()
    const res = mockRes()

    await middleware(req as Request, res as Response, next)

    expect(res.setHeader).toHaveBeenCalledWith("X-RateLimit-Limit", 10)
    expect(res.setHeader).toHaveBeenCalledWith("X-RateLimit-Remaining", 7)
  })

  it("sets expiry only on first request (count === 1)", async () => {
    vi.mocked(redis.incr).mockResolvedValue(1)   // first request
    vi.mocked(redis.expire).mockResolvedValue(1)

    const middleware = rateLimit({ windowMs: 60_000, max: 10 })
    await middleware(mockReq() as Request, mockRes() as Response, next)
    expect(redis.expire).toHaveBeenCalledTimes(1)

    vi.mocked(redis.incr).mockResolvedValue(2)   // second request
    await middleware(mockReq() as Request, mockRes() as Response, next)
    expect(redis.expire).toHaveBeenCalledTimes(1)  // not called again
  })
})
