/**
 * ESLint flat config for Fizz.
 *
 * typescript-eslint needs the classic TypeScript compiler API, which
 * TypeScript 7 no longer ships. This package therefore depends on TypeScript 6
 * for linting only. It has its own install (`tools/eslint/node_modules`,
 * set up by the root `postinstall`) so npm cannot hoist anything onto the
 * root TypeScript 7. Type checking everywhere else uses the repository's
 * TypeScript 7 (`tsc`).
 */
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import type { Linter } from "eslint";

export const ignores: string[] = [
  "**/node_modules/**",
  "**/dist/**",
  "**/target/**",
  "**/src-tauri/gen/**",
  "**/*.tsbuildinfo",
];

const config: Linter.Config[] = [
  { ignores },
  js.configs.recommended,
  ...(tseslint.configs.strict as Linter.Config[]),
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    rules: {
      // Every `any` needs a comment that says why.
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/ban-ts-comment": [
        "error",
        { "ts-expect-error": "allow-with-description", "ts-ignore": true },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
];

export default config;
