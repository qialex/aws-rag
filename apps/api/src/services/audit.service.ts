import { query } from "../db/postgres"

type AuditEvent =
  | "magic_link_requested"
  | "magic_link_verified"
  | "magic_link_failed"
  | "token_refreshed"
  | "logout"
  | "logout_all"
  | "document_uploaded"
  | "document_deleted"
  | "document_processed"
  | "document_failed"
  | "rag_query"

interface AuditParams {
  userId?: string
  event: AuditEvent
  ip?: string
  userAgent?: string
  metadata?: Record<string, unknown>
}

export const auditService = {
  // Fire-and-forget — never block the request for audit logging
  log(params: AuditParams): void {
    query(
      `INSERT INTO audit_log (user_id, event, ip_address, user_agent, metadata)
       VALUES ($1, $2, $3::inet, $4, $5)`,
      [
        params.userId ?? null,
        params.event,
        params.ip ?? null,
        params.userAgent ?? null,
        JSON.stringify(params.metadata ?? {}),
      ]
    ).catch((err) => {
      // Audit failure should never crash the app
      console.error("[audit] Failed to log event:", err)
    })
  },
}
