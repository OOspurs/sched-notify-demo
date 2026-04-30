declare const __brand: unique symbol;
type Brand<K, T> = K & { readonly [__brand]: T };

export type ManagerId    = Brand<string, 'ManagerId'>;
export type TechnicianId = Brand<string, 'TechnicianId'>;
export type QuoteId      = Brand<string, 'QuoteId'>;
export type JobId        = Brand<string, 'JobId'>;

export const asManagerId    = (s: string): ManagerId    => s as ManagerId;
export const asTechnicianId = (s: string): TechnicianId => s as TechnicianId;
export const asQuoteId      = (s: string): QuoteId      => s as QuoteId;
export const asJobId        = (s: string): JobId        => s as JobId;
