import "dotenv/config"
import "express-async-errors"
import express from "express"
import helmet from "helmet"
import cors from "cors"
import cookieParser from "cookie-parser"
import { authRouter } from "./routes/auth"
import { ragRouter } from "./routes/rag"
import { documentsRouter } from "./routes/documents"
import { errorHandler, requestLogger } from "./middleware/errorHandler"
import { postgres } from "./db/postgres"
import { redis } from "./db/redis"

const app = express()
const PORT = process.env.PORT ?? 3001

// Security
app.use(helmet())
app.use(cors({
  origin: process.env.APP_URL ?? "http://localhost:3000",
  credentials: true,                   // allow httpOnly cookies
}))

// Cookie parsing
app.use(cookieParser())

// Body parsing
app.use(express.json({ limit: "10mb" }))
app.use(express.urlencoded({ extended: true }))

// Logging
app.use(requestLogger)

// Health check — no auth required
app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() })
})

// Routes
app.use("/auth", authRouter)
app.use("/documents", documentsRouter)
app.use("/rag", ragRouter)

// Error handler — must be last
app.use(errorHandler)

async function start() {
  await postgres.connect()
  await redis.ping()
  console.log("✓ Postgres connected")
  console.log("✓ Redis connected")

  app.listen(PORT, () => {
    console.log(`✓ API running on http://localhost:${PORT}`)
  })
}

start().catch((err) => {
  console.error("Failed to start:", err)
  process.exit(1)
})
