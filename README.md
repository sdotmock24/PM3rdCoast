# PM3rdCoast

A small-team project management app: projects, tasks, a Kanban board, a list view and comments. It has a single user today, but the auth and data model are built for a team. It's served at **https://pm.sdotmock.com**.

| Phase | Scope | Status |
|---|---|---|
| 1 | UI with mock data, CI/CD to CloudFront | done |
| 2 | Cognito sign-in, API Gateway + Lambda, DynamoDB | **this branch** |
| 3 | Member invites, drag-drop polish | |
| 4 | Reminders (EventBridge + SES), alarms, budget alarm | |

## Architecture

```
Browser ──HTTPS──> CloudFront  pm.sdotmock.com  (ACM cert in us-east-1)
                    ├─ /*      → CloudFront Function (SPA rewrite) → S3 (private, OAC)
                    └─ /api/*  → API Gateway HTTP API  ── JWT authorizer (Cognito ID token)
                                     └─> Lambda (Node 22, arm64) ──> DynamoDB single table
Browser ──PKCE──> Cognito managed sign-in (self-signup off)

GitHub main ──> Actions ──OIDC──> GitHubActionsDeployRole ──> build API → terraform apply → build web → s3 sync → invalidate
```

Everything runs in **us-west-2** except the CloudFront certificate, which CloudFront requires to be in us-east-1.

### Key decisions

- **Same origin for app and API.** CloudFront routes `/api/*` to API Gateway, so there's no CORS. Caching is disabled on that path, and every viewer header, including `Authorization`, is forwarded.
- **The authorizer validates tokens, the Lambda authorizes.** API Gateway rejects bad or expired JWTs before Lambda runs. Every project-scoped call then checks the caller's `MEMBER#` row. Non-members get 404 (not 403), so project IDs can't be probed. Viewers can read and comment, but they can't edit.
- **One Lambda with a small router** instead of one function per route. For this size, there's less to deploy and fewer cold starts. The service layer sits behind a `Repo` interface, so its rules are unit-tested against an in-memory repo.
- **Single-table DynamoDB:**

  | PK | SK | Holds |
  |---|---|---|
  | `USER#uid` | `PROFILE` | name, email (refreshed from the token on `/api/me`) |
  | `USER#uid` | `PROJECT#pid` | projects a user belongs to |
  | `PROJECT#pid` | `META` | project |
  | `PROJECT#pid` | `MEMBER#uid` | role: owner / admin / member / viewer |
  | `PROJECT#pid` | `TASK#tid` | task (GSI1: `ASSIGNEE#uid` / `DUE#date#tid`) |
  | `TASK#tid` | `COMMENT#iso#cid` | comment |

  Creating a project writes META, the owner's MEMBER row and the USER link in one transaction.
- **No auth SDK in the browser.** `web/src/auth.ts` implements the authorization code + PKCE flow in about 150 lines. Tokens are kept in `sessionStorage` and refreshed before they expire.
- **SPA routing with a CloudFront Function**, not custom error pages. Error pages would turn the API's real 403/404 responses into `index.html` with status 200.
- **Guard rails:** deletion protection on the table and the user pool, point-in-time recovery, API throttling (20 rps, burst 50), 30-day log retention, and an S3 lifecycle rule on old build versions.

## Repo layout

```
web/      React + TypeScript + Vite
api/      Lambda handler (TypeScript, bundled with esbuild)
infra/    Terraform: S3, CloudFront, ACM, Route 53, Cognito, API Gateway, Lambda, DynamoDB
.github/  CI on pull requests; deploy on push to main
```

## Run locally

```bash
cd web && npm install && npm run dev   # mock data in localStorage, no sign-in
cd api && npm install && npm test      # API rules against an in-memory repo
```

Without `VITE_COGNITO_*` set, the web app uses the mock API. Deployed builds get those values from Terraform outputs.

## After the first Phase 2 deploy: create your user

Self-signup is off, so add yourself (and later, teammates) from the CLI:

```bash
POOL=$(cd infra && terraform output -raw cognito_user_pool_id)   # or copy it from the console
aws cognito-idp admin-create-user --region us-west-2 \
  --user-pool-id "$POOL" \
  --username you@example.com \
  --user-attributes Name=email,Value=you@example.com Name=email_verified,Value=true Name=name,Value="Sam"
```

Cognito emails a temporary password. Sign in at https://pm.sdotmock.com and set a new password. Your first sign-in starts with no projects, so use **+ New project**.

## Deploy setup (one time)

1. **Trust.** The OIDC trust policy on `GitHubActionsDeployRole` must allow this repo's `sub`. GitHub uses the immutable-ID format: `repo:sdotmock24@63878073/PM3rdCoast@1509205566:ref:refs/heads/main`.
2. **Permissions.** Phase 2 adds DynamoDB, Cognito, Lambda, API Gateway, CloudWatch Logs, CloudFront Functions and IAM. The IAM part creates the `pm3rdcoast-api-lambda` role, and the deploy role needs `iam:PassRole` on it.
3. **Repository variables** (Settings → Secrets and variables → Actions → Variables):
   - `AWS_DEPLOY_ROLE_ARN`: the role ARN
   - `TF_STATE_BUCKET`: `sdotmock-tfstate-322450712999`
   - `TF_LOCK_TABLE`: leave unset. The backend uses S3 native locking.

## Tearing down

The DynamoDB table and the Cognito user pool have deletion protection on. To destroy the stack, set `deletion_protection_enabled = false` and `deletion_protection = "INACTIVE"`, apply, then run `terraform destroy`.

## Cost

Everything is pay-per-use: S3, CloudFront (PriceClass_100), API Gateway HTTP API, Lambda, DynamoDB on-demand, Cognito, and a free ACM certificate. At personal traffic levels this should cost very little. Phase 4 adds an AWS Budgets alarm.
