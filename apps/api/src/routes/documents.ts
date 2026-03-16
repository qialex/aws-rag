import { Router } from "express"
import multer from "multer"
import { z } from "zod"
import { requireAuth } from "../middleware/auth"
import { apiRateLimit } from "../middleware/rateLimit"
import { storageService } from "../services/storage.service"
import { ragService } from "../services/rag.service"
import { queueService } from "../services/queue.service"
import { query, queryOne } from "../db/postgres"
import type { Document } from "@myapp/types"

export const documentsRouter = Router()

const QUEUE_URL = process.env.SQS_DOCUMENT_QUEUE_URL

// All document routes require auth
documentsRouter.use(requireAuth)
documentsRouter.use(apiRateLimit)

// Multer — memory storage, validate PDF only, max 20MB
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype !== "application/pdf") {
      cb(new Error("Only PDF files are accepted"))
    } else {
      cb(null, true)
    }
  },
})

// POST /documents — upload a PDF
documentsRouter.post("/", upload.single("file"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, error: "No file provided" })
  }

  const userId = req.user!.sub

  // Upload to S3
  const s3Key = await storageService.upload(
    req.file.buffer,
    req.file.originalname,
    req.file.mimetype,
    userId
  )

  // Create document record
  const docs = await query<Document>(
    `INSERT INTO documents (user_id, filename, mime_type, s3_key)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [userId, req.file.originalname, req.file.mimetype, s3Key]
  )
  const document = docs[0]!

  // Enqueue for async processing via SQS worker
  // Falls back to inline processing if queue URL not set (local dev without LocalStack)
  if (QUEUE_URL) {
    await queueService.enqueueDocument(document.id)
  } else {
    ragService.processDocument(document.id).catch((err) => {
      console.error(`Failed to process document ${document.id}:`, err)
    })
  }

  res.status(201).json({ success: true, data: document })
})

// GET /documents — list user's documents
documentsRouter.get("/", async (req, res) => {
  const { page = "1", pageSize = "20" } = req.query as Record<string, string>
  const offset = (Number(page) - 1) * Number(pageSize)

  const [docs, countResult] = await Promise.all([
    query<Document>(
      `SELECT * FROM documents
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
      [req.user!.sub, pageSize, offset]
    ),
    query<{ count: string }>(
      "SELECT COUNT(*) FROM documents WHERE user_id = $1",
      [req.user!.sub]
    ),
  ])

  res.json({
    success: true,
    data: {
      items: docs,
      total: Number(countResult[0]?.count ?? 0),
      page: Number(page),
      pageSize: Number(pageSize),
    },
  })
})

// GET /documents/:id — get single document
documentsRouter.get("/:id", async (req, res) => {
  const doc = await queryOne<Document>(
    "SELECT * FROM documents WHERE id = $1 AND user_id = $2",
    [req.params.id, req.user!.sub]
  )

  if (!doc) {
    return res.status(404).json({ success: false, error: "Document not found" })
  }

  res.json({ success: true, data: doc })
})

// GET /documents/:id/download — presigned S3 URL
documentsRouter.get("/:id/download", async (req, res) => {
  const doc = await queryOne<Document>(
    "SELECT * FROM documents WHERE id = $1 AND user_id = $2",
    [req.params.id, req.user!.sub]
  )

  if (!doc) {
    return res.status(404).json({ success: false, error: "Document not found" })
  }

  const url = await storageService.presignedDownloadUrl(doc.s3Key)
  res.json({ success: true, data: { url } })
})

// DELETE /documents/:id
documentsRouter.delete("/:id", async (req, res) => {
  const doc = await queryOne<Document>(
    "SELECT * FROM documents WHERE id = $1 AND user_id = $2",
    [req.params.id, req.user!.sub]
  )

  if (!doc) {
    return res.status(404).json({ success: false, error: "Document not found" })
  }

  // Delete from S3 + DB (chunks cascade via FK)
  await Promise.all([
    storageService.delete(doc.s3Key),
    query("DELETE FROM documents WHERE id = $1", [doc.id]),
  ])

  res.json({ success: true })
})
