/**
 * SQS Worker — Document Processing
 *
 * Runs as a separate process alongside the API.
 * Consumes messages from the document queue and calls ragService.processDocument.
 *
 * In production this runs as a second ECS task in the same cluster.
 * Locally it can be started with: npx tsx src/workers/document.worker.ts
 */

import "dotenv/config"
import { SQSClient, ReceiveMessageCommand, DeleteMessageCommand } from "@aws-sdk/client-sqs"
import { ragService } from "../services/rag.service"
import { postgres } from "../db/postgres"

const sqs = new SQSClient({
  region: process.env.AWS_REGION ?? "eu-central-1",
  ...(process.env.AWS_ENDPOINT && {
    endpoint: process.env.AWS_ENDPOINT,
    forcePathStyle: true,
  }),
})

const QUEUE_URL = process.env.SQS_DOCUMENT_QUEUE_URL!
const POLL_INTERVAL_MS = 1000
const MAX_MESSAGES = 5
const VISIBILITY_TIMEOUT = 300   // seconds — must be > max processing time

interface DocumentMessage {
  documentId: string
}

async function processMessage(body: string, receiptHandle: string): Promise<void> {
  let documentId: string | undefined

  try {
    const msg = JSON.parse(body) as DocumentMessage
    documentId = msg.documentId

    console.log(`[worker] Processing document ${documentId}`)
    await ragService.processDocument(documentId)
    console.log(`[worker] ✓ Done: ${documentId}`)

    // Delete from queue only after successful processing
    await sqs.send(new DeleteMessageCommand({
      QueueUrl: QUEUE_URL,
      ReceiptHandle: receiptHandle,
    }))
  } catch (err) {
    console.error(`[worker] ✗ Failed to process ${documentId ?? "unknown"}:`, err)
    // Don't delete — message becomes visible again after VisibilityTimeout
    // SQS will retry up to maxReceiveCount, then move to DLQ
  }
}

async function poll(): Promise<void> {
  try {
    const response = await sqs.send(new ReceiveMessageCommand({
      QueueUrl: QUEUE_URL,
      MaxNumberOfMessages: MAX_MESSAGES,
      WaitTimeSeconds: 20,          // long polling — reduces empty responses + cost
      VisibilityTimeout: VISIBILITY_TIMEOUT,
    }))

    const messages = response.Messages ?? []
    if (messages.length === 0) return

    // Process concurrently — up to MAX_MESSAGES at once
    await Promise.allSettled(
      messages.map((msg) =>
        processMessage(msg.Body!, msg.ReceiptHandle!)
      )
    )
  } catch (err) {
    console.error("[worker] SQS poll error:", err)
    await sleep(5000)  // back off on errors
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function run() {
  await postgres.connect()
  console.log("[worker] ✓ Postgres connected")
  console.log(`[worker] Polling ${QUEUE_URL}`)

  // Graceful shutdown
  process.on("SIGTERM", () => {
    console.log("[worker] SIGTERM — shutting down")
    process.exit(0)
  })

  // eslint-disable-next-line no-constant-condition
  while (true) {
    await poll()
    await sleep(POLL_INTERVAL_MS)
  }
}

run().catch((err) => {
  console.error("[worker] Fatal:", err)
  process.exit(1)
})
