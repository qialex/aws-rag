import { Router } from "express"
import { z } from "zod"
import { requireAuth } from "../middleware/auth"
import { apiRateLimit } from "../middleware/rateLimit"
import { ragService } from "../services/rag.service"

export const ragRouter = Router()

ragRouter.use(requireAuth)
ragRouter.use(apiRateLimit)

// POST /rag/query — ask a question against user's documents
ragRouter.post("/query", async (req, res) => {
  const params = z.object({
    query: z.string().min(1).max(1000),
    documentIds: z.array(z.string().uuid()).optional(),
    topK: z.number().int().min(1).max(20).optional().default(5),
  }).parse(req.body)

  const result = await ragService.query(req.user!.sub, params)
  res.json({ success: true, data: result })
})

// POST /rag/reprocess/:id — manually trigger reprocessing
ragRouter.post("/reprocess/:id", async (req, res) => {
  ragService.processDocument(req.params.id).catch(console.error)
  res.json({ success: true, message: "Reprocessing started" })
})
