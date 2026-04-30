import { test, expect } from 'vitest';
import { execSync } from 'node:child_process';

test('Prisma mutations only happen inside lib/services/', () => {
  // grep exits 0 (matches found = violation) or 1 (no matches = clean)
  let output = '';
  try {
    output = execSync(
      [
        'git grep -nE',
        '"prisma\\.[a-zA-Z]+\\.(create|update|delete|upsert|deleteMany|updateMany|createMany)"',
        '-- "src/"',
        '":!src/lib/services/"',
        '":!src/lib/notifications/"',
      ].join(' '),
      { encoding: 'utf8' }
    );
  } catch (err: unknown) {
    const e = err as { status?: number; stdout?: string };
    if (e.status === 1) {
      // exit 1 = no matches — boundary is clean
      output = e.stdout ?? '';
    } else {
      throw err;
    }
  }

  if (output.trim()) {
    throw new Error(
      `Boundary violated — Prisma mutations found outside lib/services/ or lib/notifications/:\n${output}`
    );
  }

  expect(output.trim()).toBe('');
});
