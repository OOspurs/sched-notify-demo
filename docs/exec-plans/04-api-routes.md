# 04 — API Route Handlers

> **Goal**: 4 REST endpoints + Zod validation + cookie-stub auth + error mapping.
> **Time**: 0.5h
> **Depends on**: 03 (service)
> **Unblocks**: 05 (UI), 06 (tests)

## Files to create

| Path | Method · Path | Purpose |
|---|---|---|
| `src/lib/validators.ts` | — | Zod schemas (request + response) |
| `src/lib/auth.ts` | — | `getCurrentUser()` reads cookie |
| `src/app/api/quotes/route.ts` | `GET /api/quotes?status=open` | list quotes (filtered) |
| `src/app/api/jobs/route.ts` | `POST /api/jobs` | assign |
| `src/app/api/jobs/[id]/complete/route.ts` | `POST /api/jobs/:id/complete` | complete |
| `src/app/api/technicians/[id]/jobs/route.ts` | `GET /api/technicians/:id/jobs` | tech schedule |

## Zod schemas (`validators.ts`)

```ts
import { z } from 'zod';

export const AssignJobInput = z.object({
  quoteId:      z.string().uuid(),
  technicianId: z.string().uuid(),
  startAt:      z.coerce.date(),
});

export const AssignJobResponse = z.object({
  id: z.string().uuid(),
  startAt: z.string(),
  endAt: z.string(),
  status: z.literal('scheduled'),
});

export const ConflictResponse = z.object({
  error: z.literal('slot_taken'),
  technicianId: z.string().uuid(),
  window: z.object({ startAt: z.string(), endAt: z.string() }),
});
// ... QuoteListResponse, TechScheduleResponse
```

## Auth stub (`auth.ts`)

```ts
import { cookies } from 'next/headers';

export type CurrentUser =
  | { kind: 'manager';    id: string }
  | { kind: 'technician'; id: string };

const COOKIE_NAME = 'sched_current_user';

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const c = (await cookies()).get(COOKIE_NAME);
  if (!c) return null;
  try {
    const parsed = JSON.parse(c.value);
    if ((parsed.kind === 'manager' || parsed.kind === 'technician') && typeof parsed.id === 'string') return parsed;
  } catch {}
  return null;
}

export async function requireUser(kind?: 'manager' | 'technician'): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) throw new UnauthorizedError();
  if (kind && u.kind !== kind) throw new ForbiddenError();
  return u;
}
```

Note: this is **stub** auth. README Decision §X documents it explicitly. Real auth is future hardening.

## Route handler pattern

```ts
// src/app/api/jobs/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { withTransaction } from '@/lib/db/transaction';
import { assignQuote } from '@/lib/services/assignment';
import { AssignJobInput } from '@/lib/validators';
import { requireUser } from '@/lib/auth';
import { ConflictError } from '@/lib/errors';

export async function POST(req: NextRequest) {
  const user = await requireUser('manager');
  const body = AssignJobInput.parse(await req.json());

  try {
    const job = await withTransaction((tx) =>
      assignQuote(tx, {
        quoteId:      body.quoteId      as QuoteId,
        technicianId: body.technicianId as TechnicianId,
        managerId:    user.id           as ManagerId,
        startAt:      body.startAt,
      })
    );
    return NextResponse.json(job, { status: 201 });
  } catch (e) {
    if (e instanceof ConflictError) {
      return NextResponse.json(
        { error: e.code, ...e.meta },
        { status: 409 }
      );
    }
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: 'invalid_input', issues: e.issues }, { status: 400 });
    }
    throw e;
  }
}
```

## Error mapping

| Error class | HTTP | Body shape |
|---|---|---|
| `ConflictError('slot_taken')` | 409 | `{ error: 'slot_taken', technicianId, window }` |
| `ConflictError('illegal_transition')` | 409 | `{ error: 'illegal_transition', from, to }` |
| `NotFoundError` | 404 | `{ error: 'not_found' }` |
| `ZodError` | 400 | `{ error: 'invalid_input', issues }` |
| `UnauthorizedError` | 401 | `{ error: 'unauthorized' }` |
| `ForbiddenError` | 403 | `{ error: 'forbidden' }` |
| Anything else | 500 | `{ error: 'internal' }` (log full error server-side) |

## Sample curls (paste in README later)

```bash
# List unscheduled quotes
curl -b 'sched_current_user={"kind":"manager","id":"<sarah-id>"}' \
  http://localhost:3000/api/quotes?status=open

# Assign
curl -X POST http://localhost:3000/api/jobs \
  -H 'Content-Type: application/json' \
  -b 'sched_current_user={"kind":"manager","id":"<sarah-id>"}' \
  -d '{"quoteId":"<quote-id>","technicianId":"<alex-id>","startAt":"2026-04-29T14:00:00Z"}'
# → 409 (Alex busy 14-16 from seed)

# Complete
curl -X POST http://localhost:3000/api/jobs/<job-id>/complete \
  -b 'sched_current_user={"kind":"technician","id":"<alex-id>"}'
```

## Validation

- [ ] All 4 endpoints respond 200/201
- [ ] POST `/api/jobs` with the seed-conflict slot returns **409** with structured `error: 'slot_taken'` payload
- [ ] Concurrent POST (Promise.all of 2 same-slot calls) → exactly one 201, one 409
- [ ] Zod rejects malformed body → 400 with issue array

## Commit

```
feat(api): REST route handlers + Zod + cookie-stub auth

Four endpoints (quotes/jobs/complete/tech-schedule). Service layer is wrapped
in withTransaction at the route level — services never open their own tx.

Postgres exclusion violation (SQLSTATE 23P01) maps to 409 with structured
{ error: 'slot_taken', window } payload — UI's conflict timeline reads this.

Stub auth via httpOnly cookie + role dropdown. Real auth/OAuth is documented
as future hardening (HARNESS.md).
```

## Risks

- **`cookies()` async in Next 15**: must `await cookies()` (changed from sync in 14).
- **`z.coerce.date()`**: accepts ISO strings; reject non-ISO at schema level.
- **Zod parse vs safeParse**: use `safeParse` if you want to avoid try/catch on Zod errors.
