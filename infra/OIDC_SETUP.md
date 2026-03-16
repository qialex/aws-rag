# GitHub OIDC Setup — No Long-Lived AWS Keys

This project uses OpenID Connect (OIDC) to authenticate GitHub Actions
with AWS. No AWS access keys are stored in GitHub secrets.

## Why OIDC over Access Keys

- No long-lived credentials to rotate or leak
- Scoped per repo and branch
- AWS CloudTrail shows exactly which GitHub workflow called what

---

## Setup (one-time, run once per AWS account)

### 1. Create the OIDC provider in AWS

```bash
aws iam create-open-id-connect-provider \
  --url https://token.actions.githubusercontent.com \
  --client-id-list sts.amazonaws.com \
  --thumbprint-list 6938fd4d98bab03faadb97b34396831e3780aea1
```

### 2. Create the IAM role

Replace `YOUR_GITHUB_ORG` and `YOUR_REPO_NAME`:

```bash
aws iam create-role \
  --role-name myapp-github-deploy \
  --assume-role-policy-document '{
    "Version": "2012-10-17",
    "Statement": [{
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::ACCOUNT_ID:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com"
        },
        "StringLike": {
          "token.actions.githubusercontent.com:sub":
            "repo:YOUR_GITHUB_ORG/YOUR_REPO_NAME:ref:refs/heads/main"
        }
      }
    }]
  }'
```

### 3. Attach required permissions to the role

```bash
# ECR — push Docker images
aws iam attach-role-policy \
  --role-name myapp-github-deploy \
  --policy-arn arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryPowerUser

# ECS — update service
aws iam attach-role-policy \
  --role-name myapp-github-deploy \
  --policy-arn arn:aws:iam::aws:policy/AmazonECS_FullAccess

# CDK — deploy infrastructure (scope this down in production)
aws iam attach-role-policy \
  --role-name myapp-github-deploy \
  --policy-arn arn:aws:iam::aws:policy/AdministratorAccess
```

### 4. Add to GitHub Secrets

In your repo → Settings → Secrets → Actions:

```
AWS_DEPLOY_ROLE_ARN = arn:aws:iam::ACCOUNT_ID:role/myapp-github-deploy
API_URL             = https://your-api-domain.com
ALERT_EMAIL         = ops@yourdomain.com
VERCEL_TOKEN        = (from vercel.com/account/tokens)
VERCEL_ORG_ID       = (from vercel project settings)
VERCEL_PROJECT_ID   = (from vercel project settings)
```

---

## How it works in the workflow

```yaml
- uses: aws-actions/configure-aws-credentials@v4
  with:
    role-to-assume: ${{ secrets.AWS_DEPLOY_ROLE_ARN }}
    aws-region: eu-central-1
```

GitHub exchanges the OIDC token for temporary AWS credentials
that expire after 1 hour. No keys stored anywhere.
