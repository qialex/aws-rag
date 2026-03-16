import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs"

const sqs = new SQSClient({
  region: process.env.AWS_REGION ?? "eu-central-1",
  ...(process.env.AWS_ENDPOINT && {
    endpoint: process.env.AWS_ENDPOINT,
    forcePathStyle: true,
  }),
})

const QUEUE_URL = process.env.SQS_DOCUMENT_QUEUE_URL!

export const queueService = {
  // Push document ID to SQS — worker picks it up asynchronously
  async enqueueDocument(documentId: string): Promise<void> {
    await sqs.send(new SendMessageCommand({
      QueueUrl: QUEUE_URL,
      MessageBody: JSON.stringify({ documentId }),
      // Deduplication via MessageDeduplicationId (FIFO) or natural via SQS
    }))
  },
}
