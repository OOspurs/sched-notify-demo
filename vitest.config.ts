import { defineConfig } from "vitest/config";
import { resolve } from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
    },
  },
  test: {
    projects: [
      {
        resolve: {
          alias: {
            "@": resolve(__dirname, "./src"),
          },
        },
        test: {
          name: "app",
          include: ["tests/**/*.test.ts"],
          environment: "node",
          globals: true,
          globalSetup: ["tests/setup.ts"],
          testTimeout: 120_000,
          hookTimeout: 30_000,
          fileParallelism: false,
        },
      },
      {
        test: {
          name: "eslint",
          include: ["eslint-plugin-sched/tests/**/*.test.ts"],
          environment: "node",
          globals: true,
        },
      },
    ],
  },
});
