# 07 — ESLint Plugin

> **Goal**: HARNESS Layer 5 — 4 custom AST-level rules catching N+1 / unbounded query / raw SQL / non-tx read-after-write. Inspired by carsage's eslint-plugin-carsage.
> **Time**: 0.5h
> **Depends on**: 01 (eslint base), parallel with 03/04/05 (so we have real code to lint)
> **Unblocks**: 08 (CI runs lint)

## Files to create

```
eslint-plugin-sched/
├── package.json
├── index.ts                                        — exports rules object
├── rules/
│   ├── no-prisma-findmany-without-take.ts
│   ├── no-prisma-deep-include.ts
│   ├── no-raw-query-in-handler.ts
│   └── require-transaction-on-create-then-read.ts
└── tests/
    ├── no-prisma-findmany-without-take.test.ts
    ├── no-prisma-deep-include.test.ts
    ├── no-raw-query-in-handler.test.ts
    └── require-transaction-on-create-then-read.test.ts
```

## `index.ts`

```ts
import noPrismaFindmanyWithoutTake from './rules/no-prisma-findmany-without-take';
import noPrismaDeepInclude          from './rules/no-prisma-deep-include';
import noRawQueryInHandler          from './rules/no-raw-query-in-handler';
import requireTxOnCreateThenRead    from './rules/require-transaction-on-create-then-read';

export = {
  rules: {
    'no-prisma-findmany-without-take':       noPrismaFindmanyWithoutTake,
    'no-prisma-deep-include':                noPrismaDeepInclude,
    'no-raw-query-in-handler':               noRawQueryInHandler,
    'require-transaction-on-create-then-read': requireTxOnCreateThenRead,
  },
};
```

## Rule 1 — `no-prisma-findmany-without-take`

**Catches**: `prisma.x.findMany()` with no `take:` clause = unbounded query, OOM at scale.

```ts
import { ESLintUtils } from '@typescript-eslint/utils';

export default ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    messages: { missingTake: 'findMany without `take` is unbounded; specify a row limit.' },
    schema: [],
  },
  defaultOptions: [],
  create(ctx) {
    return {
      CallExpression(node) {
        if (node.callee.type !== 'MemberExpression') return;
        if (node.callee.property.type !== 'Identifier' || node.callee.property.name !== 'findMany') return;
        // Must be on something like prisma.x or tx.x
        const obj = node.callee.object;
        if (obj.type !== 'MemberExpression') return;
        const root = obj.object.type === 'Identifier' ? obj.object.name : null;
        if (root !== 'prisma' && root !== 'tx') return;

        const arg = node.arguments[0];
        const hasTake = arg?.type === 'ObjectExpression' &&
          arg.properties.some(p => p.type === 'Property' && p.key.type === 'Identifier' && p.key.name === 'take');

        if (!hasTake) ctx.report({ node, messageId: 'missingTake' });
      },
    };
  },
});
```

**Test**:
```ts
ruleTester.run('no-prisma-findmany-without-take', rule, {
  valid: [
    { code: 'prisma.job.findMany({ take: 50 })' },
    { code: 'tx.quote.findMany({ where: { status: "open" }, take: 100 })' },
    { code: 'arr.findMany()' }, // not on prisma/tx
  ],
  invalid: [
    { code: 'prisma.job.findMany()',                   errors: [{ messageId: 'missingTake' }] },
    { code: 'prisma.job.findMany({ where: { x: 1 } })', errors: [{ messageId: 'missingTake' }] },
    { code: 'tx.notification.findMany({ orderBy: ... })', errors: [{ messageId: 'missingTake' }] },
  ],
});
```

## Rule 2 — `no-prisma-deep-include`

**Catches**: `include` nesting depth ≥ 3 → cartesian explosion.

```ts
function depth(node): number {
  if (!node || node.type !== 'ObjectExpression') return 0;
  let max = 0;
  for (const p of node.properties) {
    if (p.type !== 'Property' || p.key.type !== 'Identifier' || p.key.name !== 'include') continue;
    const v = p.value;
    if (v.type === 'ObjectExpression') {
      let inner = 0;
      for (const ip of v.properties) {
        if (ip.type === 'Property' && ip.value.type === 'ObjectExpression') {
          inner = Math.max(inner, depth(ip.value));
        }
      }
      max = Math.max(max, 1 + inner);
    }
  }
  return max;
}

// inside CallExpression visitor: if includeDepth(arg) >= 3 → report
```

**Test**: include at depth 3 (e.g. job → quote → manager → company) is invalid; depth 2 valid.

## Rule 3 — `no-raw-query-in-handler`

**Catches**: `$queryRaw` / `$executeRaw` outside `src/lib/db/`.

```ts
const ALLOWED_DIRS = ['/src/lib/db/'];

create(ctx) {
  const filename = ctx.filename ?? ctx.getFilename();
  const isAllowed = ALLOWED_DIRS.some(d => filename.includes(d));
  if (isAllowed) return {};

  return {
    MemberExpression(node) {
      if (node.property.type !== 'Identifier') return;
      if (['$queryRaw', '$queryRawUnsafe', '$executeRaw', '$executeRawUnsafe'].includes(node.property.name)) {
        ctx.report({ node, messageId: 'rawInHandler' });
      }
    },
  };
}
```

**Test**: `$queryRaw` in `src/app/api/x/route.ts` → invalid; in `src/lib/db/queries.ts` → valid.

## Rule 4 — `require-transaction-on-create-then-read`

**Catches**: `prisma.x.create({...})` immediately followed by `prisma.x.findUnique`/etc on the same model, NOT inside a `prisma.$transaction` callback.

This is the hardest rule (state machine on AST). Simplified version: **flag any `findUnique` immediately after a `create` in the same function body if neither call uses a `tx` parameter.**

```ts
// Track within each FunctionDeclaration / ArrowFunctionExpression scope:
//   - is there a tx-param binding? (the function params include `tx` of type Tx)
// In the function body, walk top-level statements:
//   - if statement[i] = `await prisma.x.create(...)` (or assignment)
//   - and statement[i+k] within next ~5 = `await prisma.x.findUnique/findMany`
//   - and the function does NOT have a `tx` param
//   - report on the findUnique node.
```

**Test**: tight case → invalid; same code with `tx` param → valid; same code wrapped in `prisma.$transaction` → valid.

## eslint.config.ts wire-up

```ts
import sched from './eslint-plugin-sched';

export default [
  {
    plugins: { sched },
    rules: {
      'sched/no-prisma-findmany-without-take':         'error',
      'sched/no-prisma-deep-include':                  'error',
      'sched/no-raw-query-in-handler':                 'error',
      'sched/require-transaction-on-create-then-read': 'error',
    },
  },
];
```

## Validation

- [ ] Each rule has 1+ valid case test passing and 1+ invalid case test passing
- [ ] `pnpm lint` against the actual codebase produces zero offenses (we wrote it correctly; rules confirm)
- [ ] Each rule fires on a deliberately-bad demo file, then disappears when fixed (manual check)

## Commit

```
feat(lint): eslint-plugin-sched — 4 rules · HARNESS Layer 5

Custom AST-level rules catching the largest categories of bad-DB-code:
unbounded findMany, deep include explosions, raw SQL in handlers,
non-transactional read-after-write. Each rule has a per-rule test with
valid + invalid case fixtures.

Inspired by my own production project carsage's eslint-plugin-carsage
(which ships 11 such rules). Rewritten from scratch for clarity; carsage
attribution and full rule wishlist live in HARNESS.md.
```

## Risks

- **TS-ESLint API**: `ESLintUtils.RuleCreator` requires a docs URL; pass empty `docs: { description }` if linter complains.
- **`ctx.filename`**: TS-ESLint v8 uses `ctx.filename`; older v6 used `ctx.getFilename()`. Support both via fallback.
- **Rule 4 complexity**: if the state-machine rule turns into a rabbit hole, ship the other 3 and document Rule 4 as future hardening. Don't burn the budget here.
