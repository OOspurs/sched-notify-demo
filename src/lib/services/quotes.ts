import type { Quote } from '@/generated/prisma/client';
import { prisma } from '@/lib/db/client';
import type { QuoteId } from '@/lib/db/ids';

export type OpenQuoteListItem = Pick<Quote, 'id' | 'title' | 'description' | 'customerName'>;

export async function listOpenQuotes(): Promise<OpenQuoteListItem[]> {
  return prisma.quote.findMany({
    where: { status: 'open', deletedAt: null },
    orderBy: { createdAt: 'asc' },
    take: 500,
    select: { id: true, title: true, description: true, customerName: true },
  });
}

export async function getQuote(id: QuoteId): Promise<Quote> {
  return prisma.quote.findUniqueOrThrow({ where: { id } });
}
