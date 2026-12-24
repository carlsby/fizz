import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { name: "hooks", environment: "node", include: ["src/**/*.test.ts"] },
});
