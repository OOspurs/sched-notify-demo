.PHONY: dev db-reset harness test test-prop ci-local diagrams

dev:
	docker compose up -d db
	@until docker compose exec db pg_isready -U schednotify > /dev/null 2>&1; do sleep 1; done
	pnpm prisma migrate deploy
	pnpm tsx prisma/seed.ts
	pnpm concurrently "pnpm dev" "pnpm tsx src/workers/outbox.ts"

db-reset:
	docker compose down -v
	docker compose up -d db
	@until docker compose exec db pg_isready -U schednotify > /dev/null 2>&1; do sleep 1; done
	pnpm prisma migrate reset --force
	pnpm tsx prisma/seed.ts

harness:
	pnpm tsx scripts/harness.ts

test:
	pnpm vitest run

test-prop:
	pnpm vitest run conflict.property

diagrams:
	@for f in docs/diagrams/*.mmd; do \
		echo "rendering $$f"; \
		pnpm dlx -p @mermaid-js/mermaid-cli@10 mmdc -i "$$f" -o "$${f%.mmd}.svg"; \
	done
