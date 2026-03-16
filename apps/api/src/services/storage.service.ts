import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"
import { v4 as uuidv4 } from "uuid"
import type { Readable } from "stream"

const s3 = new S3Client({
  region: process.env.AWS_REGION ?? "eu-central-1",
  ...(process.env.AWS_ENDPOINT && {
    endpoint: process.env.AWS_ENDPOINT,
    forcePathStyle: true,              // required for LocalStack
  }),
  credentials: process.env.AWS_ENDPOINT
    ? { accessKeyId: "test", secretAccessKey: "test" }
    : undefined,
})

const BUCKET = process.env.S3_BUCKET ?? "myapp-documents"

export const storageService = {
  // Upload a file buffer — returns the S3 key
  async upload(
    buffer: Buffer,
    originalName: string,
    mimeType: string,
    userId: string
  ): Promise<string> {
    const ext = originalName.split(".").pop() ?? "bin"
    const key = `${userId}/${uuidv4()}.${ext}`

    await s3.send(new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: buffer,
      ContentType: mimeType,
      Metadata: {
        userId,
        originalName,
        uploadedAt: new Date().toISOString(),
      },
    }))

    return key
  },

  // Download a file as a Buffer (for PDF processing)
  async download(key: string): Promise<Buffer> {
    const response = await s3.send(new GetObjectCommand({
      Bucket: BUCKET,
      Key: key,
    }))

    const stream = response.Body as Readable
    const chunks: Buffer[] = []
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    }
    return Buffer.concat(chunks)
  },

  // Presigned URL — lets frontend download directly from S3, no proxy
  async presignedDownloadUrl(key: string, expiresIn = 3600): Promise<string> {
    return getSignedUrl(
      s3,
      new GetObjectCommand({ Bucket: BUCKET, Key: key }),
      { expiresIn }
    )
  },

  async delete(key: string): Promise<void> {
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }))
  },
}
