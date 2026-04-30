import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { UnauthorizedError, ForbiddenError } from '@/lib/errors';
import { prisma } from '@/lib/db/client';

export type CurrentUser =
  | { kind: 'manager';    id: string }
  | { kind: 'technician'; id: string };

export type CurrentUserWithName = CurrentUser & { name: string };

export const COOKIE_NAME = 'sched_current_user';

// React.cache() de-dupes per render: layout + page each call this once per
// request and share a single cookie parse.
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const c = (await cookies()).get(COOKIE_NAME);
  if (!c) return null;
  try {
    const parsed = JSON.parse(c.value) as { kind?: unknown; id?: unknown };
    if (
      (parsed.kind === 'manager' || parsed.kind === 'technician') &&
      typeof parsed.id === 'string'
    ) {
      return { kind: parsed.kind, id: parsed.id };
    }
  } catch {
    // invalid JSON — fall through to null
  }
  return null;
});

export async function requireUser(kind?: 'manager' | 'technician'): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) throw new UnauthorizedError();
  if (kind !== undefined && u.kind !== kind) throw new ForbiddenError();
  return u;
}

// Cached so getCurrentUserWithName() in the layout and requireValidUser() in
// each page handler share a single PK lookup per request.
const lookupUserName = cache(
  async (kind: 'manager' | 'technician', id: string) => {
    return kind === 'manager'
      ? prisma.manager.findUnique({ where: { id }, select: { name: true } })
      : prisma.technician.findUnique({ where: { id }, select: { name: true } });
  },
);

/**
 * RSC-only: parse cookie + verify the user still exists in DB. Returns the
 * user with display name, or null if no cookie / invalid JSON / deleted user.
 * Use this from layout.tsx for the picker — it never throws.
 */
export async function getCurrentUserWithName(): Promise<CurrentUserWithName | null> {
  const u = await getCurrentUser();
  if (!u) return null;
  const row = await lookupUserName(u.kind, u.id);
  if (!row) return null;
  return { ...u, name: row.name };
}

/**
 * RSC-only: like requireUser, but ALSO confirms the user still exists in the DB.
 * If the cookie points at a deleted/reseeded user, redirects to / so the picker
 * can show. Single PK lookup, < 1ms; safe to call per page render.
 *
 * Note: in Next.js 16, RSCs cannot mutate cookies (only Server Actions / Route
 * Handlers can). The stale cookie therefore stays around until the user picks
 * a new identity (which overwrites it) — acceptable for the take-home stub
 * auth. Production with httpOnly + signed cookies would route the redirect
 * through a Route Handler that performs the delete.
 */
export async function requireValidUser(kind?: 'manager' | 'technician'): Promise<CurrentUser> {
  const u = await requireUser(kind);
  const exists = await lookupUserName(u.kind, u.id);
  if (!exists) redirect('/?session=stale');
  return u;
}
