# PM3rdCoast

A small-team project management app: projects, tasks, a Kanban board, a list view and comments. Today it has a single user. It's served at **https://pm.sdotmock.com**.

| Phase | Scope | Status |
|---|---|---|
| 1 | UI with mock data, CI/CD to CloudFront | **this commit** |
| 2 | Cognito auth, API Gateway + Lambda, DynamoDB CRUD | next |
| 3 | Comments synced, member invites, drag-drop polish | |
| 4 | Reminders (EventBridge + SES), alarms, budget alarm | |

## Architecture (Phase 1)

```
Browser ──HTTPS──> CloudFront (pm.sdotmock.com, ACM cert in us-east-1)
                      │  Origin Access Control (SigV4)
                      ▼
                   S3 bucket (private, versioned)   ← region: us-west-2

GitHub (main) ──> Actions ──OIDC──> GitHubActionsDeployRole ──> terraform apply + s3 sync + invalidation
```

Key decisions:
- **Separate app on a subdomain.** It has its own auth and data, so it deploys and fails independently of the portfolio. The portfolio links here from a case-study page.
- **Private bucket + OAC.** There's no public S3 website endpoint. Only this distribution can read the bucket.
- **Mock API behind an interface** (`web/src/types.ts → Api`). Phase 2 swaps in an HTTP client without touching the UI. The mock already enforces the same role checks the Lambda will.
- **Team-ready model from day one.** Item keys mirror the DynamoDB single-table design (`PROJECT#id / TASK#id`, `PROJECT#id / MEMBER#userId`, …).
- **Own state key** (`pm-site/terraform.tfstate`) in the shared aws-foundation backend, so this stack can be destroyed without touching anything else.

## Repo layout

```
web/      React + TypeScript + Vite (no UI libraries yet)
infra/    Terraform: S3, CloudFront, ACM, Route 53
.github/  CI on pull requests; deploy on push to main
```

## Run locally

```bash
cd web
npm install        # commit the generated package-lock.json
npm run dev        # http://localhost:5173
npm test
npm run build
```

Mock data lives in your browser's localStorage. Use **Reset** in the sidebar to reseed it.

## First deploy

1. **Create the GitHub repo** and push this code.
2. **Trust the repo in your deploy role.** The OIDC trust policy on `GitHubActionsDeployRole` must allow
   `repo:sdotmock24/PM3rdCoast:ref:refs/heads/main` in `token.actions.githubusercontent.com:sub`.
3. **Grant the role permissions** for this stack, if it doesn't already have them:
   - `s3:*` on `arn:aws:s3:::pm-site-web-*` and its objects
   - `cloudfront:*Distribution*`, `cloudfront:*OriginAccessControl*`, `cloudfront:CreateInvalidation`, `cloudfront:Get*`, `cloudfront:List*`, `cloudfront:TagResource`
   - `acm:RequestCertificate`, `acm:DescribeCertificate`, `acm:DeleteCertificate`, `acm:ListTagsForCertificate`, `acm:AddTagsToCertificate` (us-east-1)
   - `route53:GetHostedZone`, `route53:ListHostedZones`, `route53:ListResourceRecordSets`, `route53:ChangeResourceRecordSets`, `route53:GetChange` on the sdotmock.com zone
   - read/write on the state bucket key `pm-site/*` (plus the lock table if you use one)
4. **Set repo variables** (Settings → Secrets and variables → Actions → Variables):
   - `AWS_DEPLOY_ROLE_ARN`: the role ARN
   - `TF_STATE_BUCKET`: the aws-foundation state bucket
   - `TF_LOCK_TABLE`: *(optional)* a DynamoDB lock table name. Leave it unset to use S3 native locking (Terraform ≥ 1.10).
5. **Push to `main`.** The Deploy workflow runs CI, `terraform apply`, uploads the build and invalidates the cache. The first run takes longer while the certificate validates and CloudFront deploys.

To run Terraform from your laptop instead: copy `infra/backend.hcl.example` → `backend.hcl` and `terraform.tfvars.example` → `terraform.tfvars`, then run
`terraform init -backend-config=backend.hcl && terraform apply`.

## Cost

Everything is pay-per-use: S3, CloudFront (PriceClass_100), Route 53 queries, and a free public ACM certificate. At personal traffic levels the cost should be negligible. Add an AWS Budgets alarm in Phase 4.
