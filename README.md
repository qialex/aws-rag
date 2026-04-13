# MyApp — Node.js + AWS + RAG Monorepo 

Full-stack application with:
- **Backend** — Node.js / Express / TypeScript
- **Frontend** — Next.js 14 (App Router)
- **Auth** — Magic link via AWS SES, JWT + httpOnly refresh cookies
- **RAG Pipeline** — PDF upload → S3 → text extraction → OpenAI embeddings → pgvector → GPT-4o answers
- **Infrastructure** — AWS CDK (VPC, ECS Fargate, RDS/pgvector, ElastiCache, S3, SES)
- **Local dev** — Docker Compose with LocalStack, Postgres, Redis

---

## Structure

```
myapp/
  apps/
    api/          Node.js backend (Express + TypeScript)
    web/          Next.js frontend
  packages/
    types/        Shared TypeScript interfaces (User, Document, RAGResult…)
  infra/          AWS CDK stacks
  .github/
    workflows/    CI/CD — test + build + ECS deploy + CDK deploy
```

---

## Quick Start (Local)

### 1. Prerequisites
- Docker + Docker Compose
- Node.js 20+
- An OpenAI API key

### 2. Environment
```bash
cp .env.example .env
# Edit .env — set OPENAI_API_KEY and JWT_SECRET at minimum
```

Docker Compose loads `.env` automatically. To run the API outside Docker, use:
```bash
npm run dev --workspace=apps/api   # runs from root so dotenv finds .env
```

### 3. Start everything
```bash
docker-compose up
```

Services:
| Service    | URL                        |
|------------|----------------------------|
| API        | http://localhost:3001       |
| Web        | http://localhost:3000       |
| LocalStack | http://localhost:4566       |
| Postgres   | localhost:5432             |
| Redis      | localhost:6379             |

### 4. Run migrations
```bash
npm run db:migrate
```

---

## API Reference

### Auth
```
POST /auth/magic-link        { email }           → sends magic link email
GET  /auth/verify?token=...                      → exchanges token for JWT
POST /auth/refresh                               → refresh access token (uses cookie)
POST /auth/logout                                → invalidates session
POST /auth/logout-all                            → invalidates all sessions
GET  /auth/me                                    → current user
```

### Documents
```
POST   /documents              multipart/form-data  → upload PDF
GET    /documents                                   → list documents
GET    /documents/:id                               → get document
GET    /documents/:id/download                      → presigned S3 URL
DELETE /documents/:id                               → delete document + chunks
```

### RAG
```
POST /rag/query    { query, documentIds?, topK? }  → ask a question
POST /rag/reprocess/:id                            → reprocess a document
```

---

## How the RAG Pipeline Works

```
1. User uploads PDF
2. File stored in S3
3. Document record created in Postgres (status: pending)
4. PDF text extracted (pdf-parse)
5. Text split into 500-char chunks with 50-char overlap
6. All chunks embedded via OpenAI text-embedding-3-small (batch)
7. Embeddings stored in Postgres via pgvector (vector column)
8. Document marked ready

On query:
1. User question embedded via same model
2. Cosine similarity search against pgvector (ivfflat index)
3. Top 5 chunks retrieved
4. Chunks passed as context to GPT-4o
5. Answer + sources returned
```

---

## Deploy to AWS

### Prerequisites
- AWS account with CDK bootstrapped: `cdk bootstrap`
- GitHub OIDC role configured (see infra README)

### First deploy
```bash
cd infra
npm ci
npx cdk deploy
```

### Subsequent deploys
Push to `main` — GitHub Actions handles it automatically.

### AWS Services

| Service | Purpose |
|---------|---------|
| **ECS Fargate** | Runs the API container and worker |
| **ECR** | Stores Docker images |
| **ALB** | Load balancer in front of ECS |
| **RDS (PostgreSQL)** | Main database + pgvector for embeddings |
| **ElastiCache (Redis)** | Sessions, magic link tokens, rate limiting |
| **S3** | PDF document storage |
| **SQS** | Document processing queue |
| **SES** | Magic link emails |
| **VPC + Subnets + NAT** | Network isolation |
| **Secrets Manager** | JWT secret, DB credentials |
| **IAM** | Task roles, OIDC for GitHub Actions |
| **CloudWatch** | Logs, metrics, alarms, dashboard |
| **SNS** | Alert notifications via email |
| **Route 53** | DNS — `api.yourdomain.com` alias to ALB |
| **ACM** | TLS certificates — free, auto-renews via DNS validation |

> **ACM note:** certificates attach to the ALB, not the container. The ALB terminates TLS and forwards plain HTTP to ECS inside the VPC. DNS validation via Route 53 is fully automated in CDK — no manual steps after first deploy.

---

## Key Design Decisions

| Decision | Rationale |
|---|---|
| Magic link only | No passwords to store or leak |
| httpOnly cookie for refresh token | XSS-proof |
| `redis.getdel` for magic tokens | Atomic — prevents double-use race condition |
| pgvector over Pinecone | One less service, Postgres already present |
| Batch embeddings | Single OpenAI API call for all chunks |
| IVFFlat index | Fast approximate search, good for < 1M vectors |
| CDK over Terraform | TypeScript throughout — same language as app |
| OIDC over long-lived AWS keys | No secrets stored in GitHub |
