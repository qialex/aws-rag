#!/bin/bash
# This script runs automatically when LocalStack starts
# It provisions the AWS resources needed for local development

set -e
AWS="aws --endpoint-url=http://localhost:4566 --region eu-central-1"

echo "→ Creating S3 bucket..."
$AWS s3 mb s3://myapp-documents || true

echo "→ Creating SQS queue for document processing..."
$AWS sqs create-queue \
  --queue-name myapp-documents \
  --attributes '{
    "VisibilityTimeout": "300",
    "MessageRetentionPeriod": "86400"
  }' || true

echo "→ Creating SQS dead-letter queue..."
$AWS sqs create-queue \
  --queue-name myapp-documents-dlq || true

echo "→ Verifying SES email identity (local only)..."
$AWS ses verify-email-identity \
  --email-address noreply@myapp.com || true

echo "✓ LocalStack resources ready"
