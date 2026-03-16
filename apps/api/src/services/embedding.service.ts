import OpenAI from "openai"

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })

const EMBEDDING_MODEL = process.env.OPENAI_EMBEDDING_MODEL ?? "text-embedding-3-small"
const EMBEDDING_DIMENSIONS = 1536

// Split text into chunks with overlap
// Simple but effective for most documents
export function chunkText(
  text: string,
  chunkSize = 500,     // characters
  overlap = 50         // overlap between chunks to preserve context
): string[] {
  const chunks: string[] = []
  let start = 0

  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length)
    const chunk = text.slice(start, end).trim()
    if (chunk.length > 0) chunks.push(chunk)
    start += chunkSize - overlap
  }

  return chunks
}

export const embeddingService = {
  // Embed a single string
  async embed(text: string): Promise<number[]> {
    const response = await openai.embeddings.create({
      model: EMBEDDING_MODEL,
      input: text.replace(/\n/g, " "),  // newlines degrade quality
    })
    return response.data[0]!.embedding
  },

  // Batch embed — OpenAI supports up to 2048 inputs per request
  async embedBatch(texts: string[]): Promise<number[][]> {
    const response = await openai.embeddings.create({
      model: EMBEDDING_MODEL,
      input: texts.map((t) => t.replace(/\n/g, " ")),
    })
    return response.data.map((d) => d.embedding)
  },

  dimensions: EMBEDDING_DIMENSIONS,
}
