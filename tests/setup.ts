import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { execSync } from 'node:child_process';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

let container: StartedPostgreSqlContainer | undefined;
let _p: PrismaClient | undefined;

export async function setup(): Promise<void> {
  if (process.env['CI'] && process.env['DATABASE_URL']) {
    // DATABASE_URL already set by CI service container — skip testcontainers
  } else if (process.env['USE_DOCKER_COMPOSE_DB'] === '1') {
    process.env['DATABASE_URL'] = 'postgresql://schednotify:schednotify_dev@localhost:5436/sched_notify';
  } else {
    try {
      container = await new PostgreSqlContainer('postgres:16')
        .withDatabase('test')
        .withUsername('test')
        .withPassword('test')
        .start();
      process.env['DATABASE_URL'] = container.getConnectionUri();
    } catch (err) {
      console.warn('[setup] testcontainers failed — falling back to docker-compose DB:', err);
      process.env['DATABASE_URL'] = 'postgresql://schednotify:schednotify_dev@localhost:5436/sched_notify';
    }
  }
  execSync('pnpm prisma migrate deploy', { env: process.env, stdio: 'inherit' });
}

export async function teardown(): Promise<void> {
  await _p?.$disconnect();
  await container?.stop();
}

export async function resetDb(): Promise<void> {
  const url = process.env['DATABASE_URL'];
  if (!url) throw new Error('DATABASE_URL not set — did globalSetup run?');
  if (!_p) _p = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  await _p.$executeRawUnsafe(
    'TRUNCATE TABLE notification, job, quote, technician, manager RESTART IDENTITY CASCADE'
  );
}
