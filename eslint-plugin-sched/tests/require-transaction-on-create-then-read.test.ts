import { describe, it } from 'vitest';
import { RuleTester } from 'eslint';
import rule from '../rules/require-transaction-on-create-then-read';

RuleTester.describe = describe as unknown as typeof RuleTester.describe;
RuleTester.it = it as unknown as typeof RuleTester.it;

const ruleTester = new RuleTester({ languageOptions: { ecmaVersion: 2020 } });

ruleTester.run('require-transaction-on-create-then-read', rule as never, {
  valid: [
    // tx parameter in scope → safe
    {
      code: `async function assignQuote(tx) {
        await tx.job.create({ data: {} });
        await tx.job.findUnique({ where: { id: 1 } });
      }`,
    },
    // wrapped in $transaction → safe
    {
      code: `async function run() {
        await prisma.$transaction(async (tx) => {
          await prisma.job.create({ data: {} });
          return prisma.job.findUnique({ where: { id: 1 } });
        });
      }`,
    },
    // create-only, no read → safe
    {
      code: `async function createOnly() {
        await prisma.job.create({ data: {} });
      }`,
    },
    // read-only, no create → safe
    {
      code: `async function readOnly() {
        return prisma.job.findUnique({ where: { id: 1 } });
      }`,
    },
  ],
  invalid: [
    // bare create then findUnique, no tx
    {
      code: `async function bad() {
        await prisma.job.create({ data: {} });
        return prisma.job.findUnique({ where: { id: 1 } });
      }`,
      errors: [{ messageId: 'missingTx' }],
    },
    // bare create then findMany, no tx
    {
      code: `async function bad2() {
        await prisma.job.create({ data: {} });
        return prisma.job.findMany({ take: 10 });
      }`,
      errors: [{ messageId: 'missingTx' }],
    },
  ],
});
