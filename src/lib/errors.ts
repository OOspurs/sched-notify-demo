export class ConflictError extends Error {
  readonly code: string;
  readonly meta: unknown;

  constructor(code: string, meta?: unknown) {
    super(code);
    this.name = 'ConflictError';
    this.code = code;
    this.meta = meta;
  }
}

export class NotFoundError extends Error {
  constructor(entity: string, id?: string) {
    super(id ? `${entity} not found: ${id}` : `${entity} not found`);
    this.name = 'NotFoundError';
  }
}

export class UnauthorizedError extends Error {
  constructor(message = 'Unauthorized') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends Error {
  constructor(message = 'Forbidden') {
    super(message);
    this.name = 'ForbiddenError';
  }
}
