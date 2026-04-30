import { ESLintUtils } from '@typescript-eslint/utils';

export default ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    messages: {
      missingTake: 'findMany without `take` is unbounded; specify a row limit.',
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
          node.callee.property.name !== 'findMany'
        ) return;
        const obj = node.callee.object;
        if (obj.type !== 'MemberExpression') return;
        const root = obj.object.type === 'Identifier' ? obj.object.name : null;
        if (root !== 'prisma' && root !== 'tx') return;

        const arg = node.arguments[0];
        const hasTake =
          arg?.type === 'ObjectExpression' &&
          arg.properties.some(
            p =>
              p.type === 'Property' &&
              p.key.type === 'Identifier' &&
              p.key.name === 'take',
          );

        if (!hasTake) ctx.report({ node, messageId: 'missingTake' });
      },
    };
  },
});
