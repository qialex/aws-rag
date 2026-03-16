import { z } from "zod"

// Validate all required env vars at startup
// App crashes immediately with a clear error if something is missing
// Better than mysterious failures later at runtime

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(3001),
  APP_URL: z.string().url().default("http://localhost:3000"),

  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),

  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),

  MAGIC_LINK_EXPIRES_SECONDS: z.coerce.number().default(900),

  AWS_REGION: z.string().default("eu-central-1"),
  AWS_ENDPOINT: z.string().url().optional(),      // set in local dev only
  S3_BUCKET: z.string().min(1),
  SQS_DOCUMENT_QUEUE_URL: z.string().optional(),  // optional — falls back to inline
  SES_FROM_EMAIL: z.string().email(),

  OPENAI_API_KEY: z.string().min(1),
  OPENAI_EMBEDDING_MODEL: z.string().default("text-embedding-3-small"),
  OPENAI_CHAT_MODEL: z.string().default("gpt-4o"),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(60_000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().default(100),
  RATE_LIMIT_AUTH_MAX: z.coerce.number().default(5),
})

export type Env = z.infer<typeof envSchema>

export function validateEnv(): Env {
  const result = envSchema.safeParse(process.env)

  if (!result.success) {
    const missing = result.error.errors
      .map((e) => `  ${e.path.join(".")}: ${e.message}`)
      .join("\n")
    throw new Error(`Invalid environment variables:\n${missing}`)
  }

  return result.data
}

// Call once at startup — throws if anything is missing
export const env = validateEnv()
