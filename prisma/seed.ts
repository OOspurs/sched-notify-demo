import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

const url = process.env['DATABASE_URL'];
if (!url) throw new Error('DATABASE_URL is not set');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

async function main() {
  const _sarah  = await prisma.manager.create({ data: { name: 'Sarah Chen',     email: 'sarah@example.test' } });
  const marcus   = await prisma.manager.create({ data: { name: 'Marcus Johnson', email: 'marcus@example.test' } });
  const _priya  = await prisma.manager.create({ data: { name: 'Priya Patel',    email: 'priya@example.test' } });

  const alex  = await prisma.technician.create({ data: { name: 'Alex Rivera', email: 'alex@example.test' } });
  const _jamie = await prisma.technician.create({ data: { name: 'Jamie Kim',   email: 'jamie@example.test' } });
  const _sam   = await prisma.technician.create({ data: { name: 'Sam Tanaka',  email: 'sam@example.test' } });

  await prisma.quote.createMany({ data: [
    { title: 'Kitchen renovation',      customerName: 'Hartman family',       description: 'Full kitchen remodel...' },
    { title: 'HVAC unit replacement',   customerName: 'Riverside Apartments', description: 'Replace 3rd-floor unit...' },
    { title: 'Bathroom retiling',       customerName: 'Chen residence',       description: 'Master bath retile, 80sqft' },
    { title: 'Garage door installation', customerName: 'Patel property',      description: 'New automated double-door' },
    { title: 'Deck refinishing',        customerName: 'Wilson home',          description: 'Sand and stain 200 sqft cedar' },
  ] });

  // Pre-existing job for Alex on 2026-04-29 14:00–16:00 (used by Phase 6 conflict tests).
  // Bypassing the service layer here, so we must mirror its quote.status sync manually.
  const hvac = await prisma.quote.findFirstOrThrow({ where: { title: 'HVAC unit replacement' } });
  await prisma.job.create({ data: {
    quoteId: hvac.id, technicianId: alex.id, managerId: marcus.id,
    startAt: new Date('2026-04-29T14:00:00Z'),
    endAt:   new Date('2026-04-29T16:00:00Z'),
    status: 'scheduled',
  } });
  await prisma.quote.update({ where: { id: hvac.id }, data: { status: 'scheduled' } });
}

main().finally(() => prisma.$disconnect());
