import noPrismaFindmanyWithoutTake from './rules/no-prisma-findmany-without-take';
import noPrismaDeepInclude from './rules/no-prisma-deep-include';
import noRawQueryInHandler from './rules/no-raw-query-in-handler';
import requireTxOnCreateThenRead from './rules/require-transaction-on-create-then-read';

export default {
  rules: {
    'no-prisma-findmany-without-take': noPrismaFindmanyWithoutTake,
    'no-prisma-deep-include': noPrismaDeepInclude,
    'no-raw-query-in-handler': noRawQueryInHandler,
    'require-transaction-on-create-then-read': requireTxOnCreateThenRead,
  },
};
