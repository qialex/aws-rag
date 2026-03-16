import type { Request, Response, NextFunction } from "express"
import jwt from "jsonwebtoken"
import type { JWTPayload } from "@myapp/types"

// Extend Express Request to carry user context
declare global {
  namespace Express {
    interface Request {
      user?: JWTPayload
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization

  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ success: false, error: "Missing token" })
  }

  const token = authHeader.slice(7)

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET!) as JWTPayload
    req.user = payload
    next()
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      return res.status(401).json({ success: false, error: "Token expired" })
    }
    return res.status(401).json({ success: false, error: "Invalid token" })
  }
}

export function requireRole(role: "admin" | "user") {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ success: false, error: "Unauthorized" })
    }
    if (req.user.role !== role && req.user.role !== "admin") {
      return res.status(403).json({ success: false, error: "Forbidden" })
    }
    next()
  }
}
