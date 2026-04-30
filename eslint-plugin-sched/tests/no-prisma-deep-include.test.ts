import { describe, it } from 'vitest';
import { RuleTester } from 'eslint';
import rule from '../rules/no-prisma-deep-include';

RuleTester.describe = describe as unknown as typeof RuleTester.describe;
RuleTester.it = it as unknown as typeof RuleTester.it;

const ruleTester = new RuleTester({ languageOptions: { ecmaVersion: 2020 } });

ruleTester.run('no-prisma-deep-include', rule as never, {
  valid: [
    // depth 1
    {
      code: `prisma.job.findMany({
        include: { quote: true }
      })`,
    },
    // depth 2
    {
      code: `prisma.job.findMany({
        include: {
          quote: {
            include: { manager: true }
          }
        }
      })`,
    },
    // not a prisma call — ignored
    {
      code: 'service.findMany({ include: { a: { include: { b: { include: { c: true } } } } } })',
    },
  ],
  invalid: [
    // depth 3: job → quote → manager → company
    {
      code: `prisma.job.findMany({
        include: {
          quote: {
            include: {
              manager: {
                include: { company: true }
              }
            }
          }
        }
      })`,
      errors: [{ messageId: 'deepInclude' }],
    },
    // depth 3 via tx
    {
      code: `tx.job.findMany({
        include: {
          a: {
            include: {
              b: {
                include: { c: true }
              }
            }
          }
        }
      })`,
      errors: [{ messageId: 'deepInclude' }],
    },
  ],
});
