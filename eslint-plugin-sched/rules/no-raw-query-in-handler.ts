import { ESLintUtils } from '@typescript-eslint/utils';

const RAW_METHODS = [
  '$queryRaw',
  '$queryRawUnsafe',
  '$executeRaw',
  '$executeRawUnsafe',
];
const ALLOWED_DIR = '/src/lib/db/';

export default ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    messages: {
      rawInHandler:
        '`{{ method }}` is only allowed in src/lib/db/; move raw SQL to a db-layer function.',
    },
    schema: [],
  },
  defaultOptions: [],
  create(ctx) {
    // Support both TS-ESLint v8 (ctx.filename) and v6 (ctx.getFilename())
    const filename =
      (ctx.filename ??
        (ctx as unknown as { getFilename?(): string }).getFilename?.()) ??
      '';
    const normalised = filename.replace(/\\/g, '/');
    if (normalised.includes(ALLOWED_DIR)) return {};

    return {
      MemberExpression(node) {
        if (node.property.type !== 'Identifier') return;
        if (RAW_METHODS.includes(node.property.name)) {
          ctx.report({
            node,
            messageId: 'rawInHandler',
            data: { method: node.property.name },
          });
        }
      },
    };
  },
});
