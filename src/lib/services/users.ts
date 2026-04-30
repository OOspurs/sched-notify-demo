import { cache } from 'react';
import { prisma } from '@/lib/db/client';

export type AppUser =
  | { kind: 'manager';    id: string; name: string }
  | { kind: 'technician'; id: string; name: string };

/**
 * RSC-only. Manager + technician roster used by the user-picker.
 *
 * Wrapped in React.cache so the root layout and the landing page share a
 * single pair of findMany calls per request — without it, "/" hits the DB
 * 4× (layout + page each call this) instead of 2×.
 */
export const listAllAppUsers = cache(async (): Promise<AppUser[]> => {
  const [managers, technicians] = await Promise.all([
    prisma.manager.findMany({
      where: { deletedAt: null },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
      take: 200,
    }),
    prisma.technician.findMany({
      where: { deletedAt: null },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
      take: 200,
    }),
  ]);
  return [
    ...managers.map((m) => ({ kind: 'manager' as const, id: m.id, name: m.name })),
    ...technicians.map((t) => ({ kind: 'technician' as const, id: t.id, name: t.name })),
  ];
});
