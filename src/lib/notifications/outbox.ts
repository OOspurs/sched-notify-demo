import { Prisma } from '@/generated/prisma/client';
import type { Tx } from '@/lib/db/transaction';
import type { JobId } from '@/lib/db/ids';

interface NotificationInput {
  kind: 'job_assigned' | 'job_updated' | 'job_completed';
  recipientType: 'manager' | 'technician';
  recipientId: string;
  jobId: JobId;
  payload: unknown;
}

export async function writeNotification(tx: Tx, n: NotificationInput): Promise<void> {
  await tx.notification.create({
    data: {
      kind: n.kind,
      recipientType: n.recipientType,
      recipientId: n.recipientId,
      jobId: n.jobId,
      payload: n.payload as Prisma.InputJsonValue,
    },
  });
}
