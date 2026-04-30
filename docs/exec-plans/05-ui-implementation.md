# 05 — UI Implementation

> **Goal**: Translate huashu-design HTML prototypes (`docs/design-docs/frontend/`) into Next.js App Router + shadcn/ui components.
> **Time**: 1.0h
> **Depends on**: 04 (API), Phase 1 huashu-design output (done — see `docs/design-docs/frontend/`)
> **Unblocks**: 06 (tests, optional UI smoke)

## Reference artifacts

- `docs/design-docs/frontend/dispatch.html` — manager view with conflict timeline
- `docs/design-docs/frontend/schedule.html` — technician view with day overview + up-next + filters

These are the visual truth. Token values, layout proportions, microinteractions all replicate from these.

## Files to create

| Path | Purpose |
|---|---|
| `tailwind.config.ts` | extend theme with design tokens |
| `src/app/globals.css` | Tailwind base + design token CSS variables |
| `src/app/layout.tsx` | top bar with current-user picker (cookie write) |
| `src/app/page.tsx` | landing — auto-redirects by role |
| `src/app/dispatch/page.tsx` | RSC manager view |
| `src/app/schedule/page.tsx` | RSC technician view |
| `src/components/ui/*` | shadcn primitives (button, card, select, input, badge) |
| `src/components/day-bar.tsx` | shared time-block visualization (used in both pages' conflict & overview) |
| `src/components/user-picker.tsx` | client component, cookie writer |

## shadcn install

```bash
pnpm dlx shadcn@latest init
pnpm dlx shadcn@latest add button card input select badge dialog table
```

## Tailwind tokens (`tailwind.config.ts`)

Lift the CSS variables from `dispatch.html`:

```ts
export default {
  theme: {
    extend: {
      colors: {
        // straight from huashu prototype
        bg:         { DEFAULT: '#ffffff', alt: '#F8FAFC', hover: '#F1F5F9' },
        border:     { DEFAULT: '#E2E8F0', strong: '#CBD5E1' },
        ink:        { 1: '#0F172A', 2: '#475569', 3: '#94A3B8' },
        primary:    { DEFAULT: '#4F46E5', hover: '#4338CA', bg: '#EEF2FF' },
        scheduled:  { DEFAULT: '#3B82F6', bg: '#DBEAFE' },
        completed:  { DEFAULT: '#10B981', bg: '#D1FAE5' },
        conflict:   { DEFAULT: '#DC2626', bg: '#FEE2E2' },
      },
      fontFamily: {
        display: ['Geist', 'Inter', 'sans-serif'],
        body:    ['Inter', 'sans-serif'],
        mono:    ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
    },
  },
} satisfies Config;
```

## RSC pattern (`dispatch/page.tsx`)

```tsx
import { listOpenQuotes } from '@/lib/services/quotes';
import { listTechnicians } from '@/lib/services/technicians';
import { requireUser } from '@/lib/auth';
import { DispatchClient } from './dispatch-client';

export default async function DispatchPage() {
  await requireUser('manager');
  const [quotes, technicians] = await Promise.all([
    listOpenQuotes(),
    listTechnicians(),
  ]);
  return <DispatchClient quotes={quotes} technicians={technicians} />;
}
```

`DispatchClient` is `'use client'` — handles selection state, form submit (via `fetch('/api/jobs', ...)`), conflict rendering.

## Form submit + conflict handling

```tsx
async function onSubmit(input: AssignJobInput) {
  setStatus('submitting');
  const res = await fetch('/api/jobs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (res.status === 201) {
    setStatus('success');
    router.refresh(); // RSC re-fetches the quote list (one fewer open quote now)
  } else if (res.status === 409) {
    const body = await res.json();
    setConflict(body); // body matches ConflictResponse Zod type
    setStatus('conflict');
  } else {
    setStatus('error');
  }
}
```

## Translating the day-bar

The horizontal time-block component used by:
- dispatch's conflict state (showing tech's day with the requested slot in red)
- schedule's "Day at a glance" (showing today's schedule with NOW marker)

Extract to `components/day-bar.tsx` so both pages share. Props:
```ts
type DayBarProps = {
  rangeStart: number;    // 8
  rangeEnd:   number;    // 18
  blocks:     Array<{ startH: number; endH: number; label: string; tone: 'scheduled' | 'completed' | 'requested' }>;
  nowMarker?: number;    // hour float, e.g., 8.5
  legend?:    boolean;
}
```

Render with absolute positioning by `pct(hour)` formula (same as huashu HTML).

## User-picker (cookie writer)

```tsx
'use client';
export function UserPicker({ users, current }: { users: User[]; current: User }) {
  const router = useRouter();
  return (
    <Select value={current.id} onValueChange={(id) => {
      document.cookie = `sched_current_user=${JSON.stringify({ kind: ..., id })}; path=/; samesite=lax; httpOnly is server-set in real impl`;
      router.refresh();
    }}>
      ...
    </Select>
  );
}
```

(The cookie is httpOnly in real impl — for stub demo, written client-side is acceptable; document trade-off.)

## Validation

- [ ] Visual parity with `docs/design-docs/frontend/*.html` — every token, spacing, hierarchy
- [ ] Manager flow: pick quote → form → submit → success message → quote disappears from list
- [ ] Conflict flow: assign Alex 2026-04-29 14:00 → 409 → conflict timeline renders Alex's day
- [ ] Technician flow: open `/schedule` as Alex → see two scheduled jobs + day-at-a-glance bar with NOW marker
- [ ] Mark complete: button → optimistic UI → API call → status badge swaps to "completed" + dashed border
- [ ] Filter pills: Today / Upcoming / Completed actually toggle visible sections

## Commit

```
feat(ui): dispatch + schedule pages — translated from huashu-design prototypes

Visual tokens lifted verbatim from docs/design-docs/frontend/. shadcn/ui
primitives + Tailwind theme extension carry the design system through.
DayBar component shared between dispatch's conflict state and schedule's
day-at-a-glance — same primitive, two contexts.

Form submission via /api/jobs; 409 response drives the conflict timeline UI.
```

## Risks

- **shadcn theme override**: shadcn defaults to its own color system; theme override must come AFTER shadcn's CSS in `globals.css`.
- **RSC + cookies**: must `await cookies()`; passing user data through props from server to client.
- **Geist font**: load via `next/font/google` (preferred over external `<link>`).
- **DayBar reuse trap**: ensure conflict-state and overview-state both use the same component; don't fork.
