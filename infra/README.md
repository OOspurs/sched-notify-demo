# Infrastructure

## Philosophy

Infrastructure is just another piece of code that needs a harness. The same trade-off principles in [HARNESS.md](../HARNESS.md) apply: explicit beats implicit, declarative beats imperative, reviewed-by-tests beats reviewed-by-eyes.

This take-home runs on `docker compose` for local development. The path to production is documented but not paved — the take-home budget is spent on the application layers, not on Terraform.

---

## Local development

```bash
docker compose up -d        # postgres + web + worker
pnpm prisma migrate dev     # apply schema + hand-written EXCLUDE migration
pnpm prisma db seed         # seed managers, technicians, quotes
pnpm dev                    # Next.js dev server + worker via concurrently
```

Services declared in `../docker-compose.yml`:

| Service | Image / build | Purpose |
|---|---|---|
| `db` | `postgres:16` | Primary store; volume-persisted |
| `web` | local Dockerfile | Next.js (web tier) |
| `worker` | same image, different command | Outbox dispatcher (background tier) |

The `worker` runs as a separate container — same code, different entrypoint — so its lifecycle and failure modes are independent of the web tier. This is the smallest correct topology; scaling either tier is a flag flip in compose, not a refactor.

---

## Cloud target — PaaS path

`../nixpacks.toml` ships at the repo root for one-click deploy on Railway / Coolify / Render. The web and worker processes are declared as separate services in the nixpacks config. Postgres is provisioned by the platform.

Use this path if the goal is "ship a demo URL today."

---

## Cloud target — AWS path

`infra/terraform/main.tf` is an **illustrative stub** showing the production target topology. It is **not run as part of the take-home** — it exists to demonstrate target-state thinking and IaC discipline.

The topology it sketches:

| Resource | Purpose |
|---|---|
| `aws_db_instance` (RDS Postgres) | Multi-AZ for prod, single-AZ for dev |
| `aws_ecs_service` × 2 | `web` and `worker` as separate ECS services |
| `aws_lb` + `aws_acm_certificate` | TLS-terminated ALB |
| `aws_secretsmanager_secret` | DB password + app env (no secrets in env vars) |
| `aws_cloudfront_distribution` | Static asset / image CDN |
| `aws_iam_role` (OIDC) | GitHub Actions deploy role; no static AWS keys |

This is modeled on the production topology of my carsage project, where a similar Terraform stack runs in `ap-southeast-2` with single-EC2 + RDS + CloudFront + KMS envelope encryption + SES + OIDC deploy.

**Why a stub instead of the real thing** — building a working AWS Terraform stack takes 2–3 hours that should go into the application code, the harness layers, and the property-based concurrency test. The stub demonstrates discipline and direction without consuming the budget.

---

## IaC promotion path

```
┌────────────────────────────────────────────────────────────────┐
│ Local        →  docker-compose.yml          (this repo, runs)  │
│ PaaS         →  nixpacks.toml               (this repo, deploy)│
│ Self-hosted  →  infra/terraform/main.tf     (this repo, illustrative)
│ Production   →  carsage-style Terraform     (out of scope)     │
└────────────────────────────────────────────────────────────────┘
```

Each step adds one tier of abstraction. The mental model is identical at every tier: declarative spec → reproducible state.

The harness applies at every tier too:
- `prisma migrate diff` is the harness for schema changes
- `terraform plan` is the harness for infra changes
- both fail loudly if the spec drifts from reality

---

## What's intentionally not here

- **No real AWS deploy job** in `.github/workflows/` — the CI workflow runs typecheck / lint / tests / migration dry-run, no `aws-actions/configure-aws-credentials@v4`. See HARNESS.md Layer 6.
- **No secrets management** beyond `.env.local` — production-bound secrets would live in Secrets Manager + KMS envelope encryption (see carsage for the working pattern).
- **No observability stack** — no CloudWatch, no Sentry, no OpenTelemetry. A real deploy would wire these; documenting the wiring without doing it would be misleading.

These omissions are deliberate. A take-home that pretends to have production observability would be a worse signal than one that admits it doesn't.
