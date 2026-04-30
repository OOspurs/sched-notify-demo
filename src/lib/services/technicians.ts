import type { Technician } from '@/generated/prisma/client';
import { prisma } from '@/lib/db/client';

export async function listTechnicians(): Promise<Pick<Technician, 'id' | 'name' | 'email'>[]> {
  return prisma.technician.findMany({
    where: { deletedAt: null },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, email: true },
  });
}
