import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';

const connectionString = process.env['DATABASE_URL'];
if (!connectionString) throw new Error('DATABASE_URL is not set');

const g = globalThis as typeof globalThis & { __prisma?: ReturnType<typeof make> };

function make() {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: connectionString! }) });
}

export const prisma = g.__prisma ?? make();

if (process.env['NODE_ENV'] !== 'production') g.__prisma = prisma;
