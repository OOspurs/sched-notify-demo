import { describe, it } from 'vitest';
import { RuleTester } from 'eslint';
import rule from '../rules/no-raw-query-in-handler';

RuleTester.describe = describe as unknown as typeof RuleTester.describe;
RuleTester.it = it as unknown as typeof RuleTester.it;

const ruleTester = new RuleTester({ languageOptions: { ecmaVersion: 2020 } });

ruleTester.run('no-raw-query-in-handler', rule as never, {
  valid: [
    {
      code: 'prisma.$queryRaw`SELECT 1`',
      filename: '/project/src/lib/db/queries.ts',
    },
    {
      code: 'prisma.$executeRaw`DELETE FROM foo`',
      filename: '/project/src/lib/db/migrations.ts',
    },
  ],
  invalid: [
    {
      code: 'prisma.$queryRaw`SELECT 1`',
      filename: '/project/src/app/api/jobs/route.ts',
      errors: [{ messageId: 'rawInHandler' }],
    },
    {
      code: 'prisma.$executeRawUnsafe("DROP TABLE jobs")',
      filename: '/project/src/lib/services/jobs.ts',
      errors: [{ messageId: 'rawInHandler' }],
    },
    {
      code: 'db.$queryRawUnsafe("SELECT * FROM secrets")',
      filename: '/project/src/lib/services/hack.ts',
      errors: [{ messageId: 'rawInHandler' }],
    },
  ],
});
