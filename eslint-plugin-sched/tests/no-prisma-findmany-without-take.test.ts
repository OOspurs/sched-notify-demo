import { describe, it } from 'vitest';
import { RuleTester } from 'eslint';
import rule from '../rules/no-prisma-findmany-without-take';

// Integrate ESLint RuleTester with vitest's describe/it
RuleTester.describe = describe as unknown as typeof RuleTester.describe;
RuleTester.it = it as unknown as typeof RuleTester.it;

const ruleTester = new RuleTester({ languageOptions: { ecmaVersion: 2020 } });

ruleTester.run('no-prisma-findmany-without-take', rule as never, {
  valid: [
    { code: 'prisma.job.findMany({ take: 50 })' },
    { code: 'tx.quote.findMany({ where: { status: "open" }, take: 100 })' },
    { code: 'arr.findMany()' },
    { code: 'service.findMany({ skip: 0 })' },
  ],
  invalid: [
    {
      code: 'prisma.job.findMany()',
      errors: [{ messageId: 'missingTake' }],
    },
    {
      code: 'prisma.job.findMany({ where: { x: 1 } })',
      errors: [{ messageId: 'missingTake' }],
    },
    {
      code: 'tx.notification.findMany({ orderBy: { name: "asc" } })',
      errors: [{ messageId: 'missingTake' }],
    },
  ],
});
