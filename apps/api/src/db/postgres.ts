import { Pool } from "pg"
import fs from "fs"
import path from "path"

export const postgres = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
})

// Typed query helper
export async function query<T = Record<string, unknown>>(
  sql: string,
  params?: unknown[]
): Promise<T[]> {
  const result = await postgres.query(sql, params)
  return result.rows as T[]
}

export async function queryOne<T = Record<string, unknown>>(
  sql: string,
  params?: unknown[]
): Promise<T | null> {
  const rows = await query<T>(sql, params)
  return rows[0] ?? null
}

export async function runMigrations() {
  const migrationsDir = path.join(__dirname, "migrations")
  const files = fs.readdirSync(migrationsDir).sort()

  await postgres.query(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id SERIAL PRIMARY KEY,
      filename TEXT UNIQUE NOT NULL,
      ran_at TIMESTAMPTZ DEFAULT NOW()
    )
  `)

  for (const file of files) {
    if (!file.endsWith(".sql")) continue

    const already = await queryOne(
      "SELECT id FROM _migrations WHERE filename = $1",
      [file]
    )
    if (already) continue

    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8")
    await postgres.query(sql)
    await postgres.query(
      "INSERT INTO _migrations (filename) VALUES ($1)",
      [file]
    )
    console.log(`✓ Migration: ${file}`)
  }
}
