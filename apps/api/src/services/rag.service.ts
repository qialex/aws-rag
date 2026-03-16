import pdfParse from "pdf-parse"
import OpenAI from "openai"
import { query, queryOne } from "../db/postgres"
import { storageService } from "./storage.service"
import { embeddingService, chunkText } from "./embedding.service"
import type { Document, DocumentChunk, RAGQuery, RAGResult } from "@myapp/types"

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
const CHAT_MODEL = process.env.OPENAI_CHAT_MODEL ?? "gpt-4o"

export const ragService = {
  // ─── Document Processing ────────────────────────────────────────────────────

  // Called by SQS worker or directly after upload
  async processDocument(documentId: string): Promise<void> {
    // Mark as processing
    await query(
      "UPDATE documents SET status = 'processing', updated_at = NOW() WHERE id = $1",
      [documentId]
    )

    try {
      const doc = await queryOne<Document>(
        "SELECT * FROM documents WHERE id = $1",
        [documentId]
      )
      if (!doc) throw new Error(`Document ${documentId} not found`)

      // Download PDF from S3
      const buffer = await storageService.download(doc.s3Key)

      // Extract text from PDF
      const parsed = await pdfParse(buffer)
      const fullText = parsed.text
      const pageCount = parsed.numpages

      if (!fullText.trim()) {
        throw new Error("No extractable text found in PDF (scanned/image-only?)")
      }

      // Split into overlapping chunks
      const chunks = chunkText(fullText, 500, 50)

      // Batch embed all chunks — more efficient than one-by-one
      const embeddings = await embeddingService.embedBatch(chunks)

      // Delete existing chunks if reprocessing
      await query("DELETE FROM document_chunks WHERE document_id = $1", [documentId])

      // Bulk insert chunks with embeddings
      for (let i = 0; i < chunks.length; i++) {
        // pgvector expects array literal: '[0.1, 0.2, ...]'
        const embeddingLiteral = `[${embeddings[i]!.join(",")}]`

        await query(
          `INSERT INTO document_chunks
             (document_id, content, chunk_index, embedding, metadata)
           VALUES ($1, $2, $3, $4::vector, $5)`,
          [
            documentId,
            chunks[i],
            i,
            embeddingLiteral,
            JSON.stringify({ pageCount }),
          ]
        )
      }

      // Mark ready
      await query(
        `UPDATE documents
         SET status = 'ready', page_count = $1, chunk_count = $2, updated_at = NOW()
         WHERE id = $3`,
        [pageCount, chunks.length, documentId]
      )
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err)
      await query(
        "UPDATE documents SET status = 'failed', error = $1, updated_at = NOW() WHERE id = $2",
        [error, documentId]
      )
      throw err
    }
  },

  // ─── RAG Query ──────────────────────────────────────────────────────────────

  async query(userId: string, params: RAGQuery): Promise<RAGResult> {
    const { query: userQuery, documentIds, topK = 5 } = params

    // Embed the user's question
    const queryEmbedding = await embeddingService.embed(userQuery)
    const embeddingLiteral = `[${queryEmbedding.join(",")}]`

    // Vector similarity search using cosine distance
    // Scope to specific documents or all user's documents
    let vectorQuery: string
    let vectorParams: unknown[]

    if (documentIds && documentIds.length > 0) {
      vectorQuery = `
        SELECT
          dc.id, dc.document_id, dc.content, dc.chunk_index, dc.metadata,
          d.filename,
          1 - (dc.embedding <=> $1::vector) AS score
        FROM document_chunks dc
        JOIN documents d ON d.id = dc.document_id
        WHERE d.user_id = $2
          AND dc.document_id = ANY($3::uuid[])
          AND d.status = 'ready'
        ORDER BY dc.embedding <=> $1::vector
        LIMIT $4
      `
      vectorParams = [embeddingLiteral, userId, documentIds, topK]
    } else {
      vectorQuery = `
        SELECT
          dc.id, dc.document_id, dc.content, dc.chunk_index, dc.metadata,
          d.filename,
          1 - (dc.embedding <=> $1::vector) AS score
        FROM document_chunks dc
        JOIN documents d ON d.id = dc.document_id
        WHERE d.user_id = $2
          AND d.status = 'ready'
        ORDER BY dc.embedding <=> $1::vector
        LIMIT $3
      `
      vectorParams = [embeddingLiteral, userId, topK]
    }

    const chunks = await query<DocumentChunk & { filename: string; score: number }>(
      vectorQuery,
      vectorParams
    )

    if (chunks.length === 0) {
      return {
        answer: "I couldn't find any relevant information in your documents.",
        sources: [],
      }
    }

    // Build context from retrieved chunks
    const context = chunks
      .map((c, i) => `[Source ${i + 1} — ${c.filename}]\n${c.content}`)
      .join("\n\n---\n\n")

    // Ask OpenAI with retrieved context
    const completion = await openai.chat.completions.create({
      model: CHAT_MODEL,
      messages: [
        {
          role: "system",
          content: `You are a helpful assistant that answers questions based strictly on the provided document context.
If the answer is not found in the context, say so clearly — do not fabricate information.
Always cite which source you're drawing from.`,
        },
        {
          role: "user",
          content: `Context from documents:\n\n${context}\n\nQuestion: ${userQuery}`,
        },
      ],
      temperature: 0.2,    // low temperature — factual retrieval, not creative
      max_tokens: 1000,
    })

    const answer = completion.choices[0]?.message?.content ?? "No answer generated"

    return {
      answer,
      sources: chunks.map((c) => ({
        documentId: c.document_id,
        filename: c.filename,
        excerpt: c.content.slice(0, 200) + (c.content.length > 200 ? "…" : ""),
        score: Math.round(c.score * 1000) / 1000,
      })),
    }
  },
}
