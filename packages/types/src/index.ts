// Auth
export interface User {
  id: string
  email: string
  role: "admin" | "user"
  createdAt: Date
  updatedAt: Date
}

export interface TokenPair {
  accessToken: string
  refreshToken: string
}

export interface JWTPayload {
  sub: string       // user id
  email: string
  role: User["role"]
  iat: number
  exp: number
}

export interface MagicLinkPayload {
  email: string
  token: string
  expiresAt: number
}

// RAG / Documents
export interface Document {
  id: string
  userId: string
  filename: string
  mimeType: string
  s3Key: string
  status: "pending" | "processing" | "ready" | "failed"
  pageCount?: number
  chunkCount?: number
  createdAt: Date
  updatedAt: Date
}

export interface DocumentChunk {
  id: string
  documentId: string
  content: string
  pageNumber?: number
  chunkIndex: number
  embedding?: number[]   // stored in pgvector
  metadata: Record<string, unknown>
}

export interface RAGQuery {
  query: string
  documentIds?: string[]  // scope to specific docs, or all if omitted
  topK?: number           // how many chunks to retrieve (default 5)
}

export interface RAGResult {
  answer: string
  sources: Array<{
    documentId: string
    filename: string
    pageNumber?: number
    excerpt: string
    score: number
  }>
}

// API responses
export interface ApiResponse<T = void> {
  success: boolean
  data?: T
  error?: string
}

export interface PaginatedResponse<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}
