import { ESLintUtils } from '@typescript-eslint/utils';
import type { TSESTree } from '@typescript-eslint/utils';

const READ_METHODS = [
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
];
const CREATE_METHOD = 'create';

function isPrismaDirectCall(
  node: TSESTree.CallExpression,
  method: string,
): boolean {
  if (node.callee.type !== 'MemberExpression') return false;
  if (
    node.callee.property.type !== 'Identifier' ||
    node.callee.property.name !== method
  )
    return false;
  const obj = node.callee.object;
  if (obj.type !== 'MemberExpression') return false;
  const root = obj.object.type === 'Identifier' ? obj.object.name : null;
  return root === 'prisma';
}

function isInsideTransaction(node: TSESTree.Node): boolean {
  let current: (TSESTree.Node & { parent?: TSESTree.Node }) | undefined =
    node as TSESTree.Node & { parent?: TSESTree.Node };
  while ((current = current.parent)) {
    if (
      current.type === 'CallExpression' &&
      current.callee.type === 'MemberExpression' &&
      current.callee.property.type === 'Identifier' &&
      current.callee.property.name === '$transaction'
    ) {
      return true;
    }
  }
  return false;
}

type FnNode =
  | TSESTree.FunctionDeclaration
  | TSESTree.FunctionExpression
  | TSESTree.ArrowFunctionExpression;

function hasTxParam(fn: FnNode): boolean {
  return fn.params.some(p => p.type === 'Identifier' && p.name === 'tx');
}

export default ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'suggestion',
    messages: {
      missingTx:
        'prisma read after create in same function without a transaction; wrap in prisma.$transaction or accept a tx parameter.',
    },
    schema: [],
  },
  defaultOptions: [],
  create(ctx) {
    const scopeStack: Array<{ hasTx: boolean; hasCreate: boolean }> = [];

    function enter(fn: FnNode) {
      scopeStack.push({ hasTx: hasTxParam(fn), hasCreate: false });
    }

    function exit() {
      scopeStack.pop();
    }

    return {
      FunctionDeclaration: enter,
      'FunctionDeclaration:exit': exit,
      FunctionExpression: enter,
      'FunctionExpression:exit': exit,
      ArrowFunctionExpression: enter,
      'ArrowFunctionExpression:exit': exit,

      CallExpression(node) {
        if (!scopeStack.length) return;
        const scope = scopeStack[scopeStack.length - 1]!;

        if (isPrismaDirectCall(node, CREATE_METHOD)) {
          scope.hasCreate = true;
          return;
        }

        if (READ_METHODS.some(m => isPrismaDirectCall(node, m))) {
          if (scope.hasTx) return;
          if (isInsideTransaction(node)) return;
          if (scope.hasCreate) {
            ctx.report({ node, messageId: 'missingTx' });
          }
        }
      },
    };
  },
});
