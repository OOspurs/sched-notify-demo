import { Prisma } from '@/generated/prisma/client';
import { prisma } from './client';

// Transaction client: PrismaClient minus the methods disallowed inside a tx
export type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

export async function withTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(fn, {
    isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    maxWait: 5_000,
    timeout: 10_000,
  });
}
