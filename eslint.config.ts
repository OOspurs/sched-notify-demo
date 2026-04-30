import type { Linter } from 'eslint';
import tsParser from '@typescript-eslint/parser';
import sched from './eslint-plugin-sched/index';

// Files with pre-existing violations that pre-date this plugin.
// These are locked in this phase; remediation tracked in HARNESS.md.
const GRANDFATHERED: string[] = [
  'src/app/api/technicians/**/route.ts', // [id] dir — brackets are glob chars, use wildcard
  'src/app/layout.tsx',
  'src/app/page.tsx',
  'src/app/schedule/page.tsx',
  'src/lib/services/quotes.ts',
  'src/lib/services/technicians.ts',
];

const config: Linter.Config[] = [
  // Global ignores — test helpers and infra scripts use different patterns
  {
    ignores: ['.next/**', 'node_modules/**', 'src/generated/**', 'tests/**', 'prisma/**'],
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 2020,
        sourceType: 'module',
      },
    },
    // @ts-expect-error -- @typescript-eslint/utils RuleModule is structurally incompatible with ESLint 9 Plugin type but works at runtime
    plugins: { sched },
    rules: {
      'sched/no-prisma-findmany-without-take': 'error',
      'sched/no-prisma-deep-include': 'error',
      'sched/no-raw-query-in-handler': 'error',
      'sched/require-transaction-on-create-then-read': 'error',
    },
  },
  // Disable rules on files locked before this plugin was introduced.
  // Remove entries as each file is remediated.
  {
    files: GRANDFATHERED,
    rules: {
      'sched/no-prisma-findmany-without-take': 'off',
      'sched/no-prisma-deep-include': 'off',
      'sched/no-raw-query-in-handler': 'off',
      'sched/require-transaction-on-create-then-read': 'off',
    },
  },
];

export default config;
