import { z } from 'zod';

export const AssignJobInput = z.object({
  quoteId:      z.string().uuid(),
  technicianId: z.string().uuid(),
  startAt:      z.coerce.date(),
});
export type AssignJobInput = z.infer<typeof AssignJobInput>;

// No request body for complete — just the job ID from the URL
export const CompleteJobInput = z.object({});
export type CompleteJobInput = z.infer<typeof CompleteJobInput>;

export const AssignJobResponse = z.object({
  id:      z.string().uuid(),
  startAt: z.string(),
  endAt:   z.string(),
  status:  z.literal('scheduled'),
});

export const ConflictResponse = z.object({
  error:        z.literal('slot_taken'),
  technicianId: z.string().uuid(),
  window:       z.object({ startAt: z.string(), endAt: z.string() }),
});

export const QuoteListResponse = z.object({
  quotes: z.array(
    z.object({
      id:           z.string().uuid(),
      title:        z.string(),
      description:  z.string().nullable(),
      customerName: z.string().nullable(),
      status:       z.string(),
      createdAt:    z.string(),
    }),
  ),
});

export const TechScheduleResponse = z.object({
  jobs: z.array(
    z.object({
      id:           z.string().uuid(),
      quoteId:      z.string().uuid(),
      technicianId: z.string().uuid(),
      startAt:      z.string(),
      endAt:        z.string(),
      status:       z.string(),
    }),
  ),
});
