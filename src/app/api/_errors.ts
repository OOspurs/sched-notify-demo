import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from '@/lib/errors';

export function mapError(e: unknown): NextResponse {
  if (e instanceof UnauthorizedError) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (e instanceof ForbiddenError) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  if (e instanceof NotFoundError) {
    return NextResponse.json({ error: 'not_found' }, { status: 404 });
  }
  if (e instanceof ConflictError) {
    const meta = typeof e.meta === 'object' && e.meta !== null
      ? (e.meta as Record<string, unknown>)
      : {};
    return NextResponse.json({ error: e.code, ...meta }, { status: 409 });
  }
  if (e instanceof ZodError) {
    return NextResponse.json({ error: 'invalid_input', issues: e.issues }, { status: 400 });
  }
  console.error('[api] unhandled error', e);
  return NextResponse.json({ error: 'internal' }, { status: 500 });
}
