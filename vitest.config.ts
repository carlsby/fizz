import { defineConfig } from "vitest/config";

// Runs every workspace's tests from the root: `npm test`.
// Each app and package with tests has its own vitest config; the root project
// covers the repository scripts.
export default defineConfig({
  test: {
    passWithNoTests: true,
    projects: [
      {
        test: {
          name: "repo",
          environment: "node",
          include: ["scripts/**/*.test.ts"],
        },
      },
      "apps/*/vitest.config.ts",
      "packages/*/vitest.config.ts",
    ],
  },
});
