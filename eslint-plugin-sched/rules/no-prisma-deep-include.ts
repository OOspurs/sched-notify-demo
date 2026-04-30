import { ESLintUtils } from '@typescript-eslint/utils';
import type { TSESTree } from '@typescript-eslint/utils';

const PRISMA_OPS = [
  'findMany', 'findFirst', 'findUnique',
  'findUniqueOrThrow', 'findFirstOrThrow',
  'create', 'update', 'delete', 'upsert',
];

function includeDepth(obj: TSESTree.ObjectExpression): number {
  let max = 0;
  for (const p of obj.properties) {
    if (
      p.type !== 'Property' ||
      p.key.type !== 'Identifier' ||
      p.key.name !== 'include'
    ) continue;
    if (p.value.type !== 'ObjectExpression') continue;
    let inner = 0;
    for (const ip of p.value.properties) {
      if (ip.type === 'Property' && ip.value.type === 'ObjectExpression') {
        inner = Math.max(inner, includeDepth(ip.value));
      }
    }
    max = Math.max(max, 1 + inner);
  }
  return max;
}

export default ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    messages: {
      deepInclude:
        'include nesting depth >= 3 risks a cartesian explosion; split into separate queries.',
    },
    schema: [],
  },
  defaultOptions: [],
  create(ctx) {
    return {
      CallExpression(node) {
        if (node.callee.type !== 'MemberExpression') return;
        if (
          node.callee.property.type !== 'Identifier' ||
          !PRISMA_OPS.includes(node.callee.property.name)
        ) return;
        const obj = node.callee.object;
        if (obj.type !== 'MemberExpression') return;
        const root = obj.object.type === 'Identifier' ? obj.object.name : null;
        if (root !== 'prisma' && root !== 'tx') return;

        const arg = node.arguments[0];
        if (!arg || arg.type !== 'ObjectExpression') return;
        if (includeDepth(arg) >= 3) {
          ctx.report({ node, messageId: 'deepInclude' });
        }
      },
    };
  },
});
