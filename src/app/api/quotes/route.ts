import { NextResponse } from 'next/server';
import { listOpenQuotes } from '@/lib/services/quotes';
import { requireUser } from '@/lib/auth';
import { mapError } from '@/app/api/_errors';

export async function GET() {
  try {
    await requireUser();
    const quotes = await listOpenQuotes();
    return NextResponse.json({ quotes });
  } catch (e) {
    return mapError(e);
  }
}
