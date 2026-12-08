// @ts-check
import eslint from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import jest from "eslint-plugin-jest";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores(["cdk.out/", "coverage/"]),
  eslint.configs.recommended,
  {
    files: ["**/*.ts"],
    extends: [tseslint.configs.recommended],
  },
  {
    // The Lambda functions, the Git hook installer and jest.config.js are CommonJS modules for Node.js
    files: ["**/*.js"],
    languageOptions: { sourceType: "commonjs", globals: globals.node },
  },
  {
    files: ["test/**/*.ts"],
    extends: [jest.configs["flat/recommended"]],
    rules: {
      // The stack tests assert with the CDK Template methods, which throw on a mismatch
      "jest/expect-expect": ["error", { assertFunctionNames: ["expect", "template.*"] }],
      // jest.isolateModules() needs require() to load a fresh copy of a Lambda handler
      "@typescript-eslint/no-require-imports": "off",
    },
  },
);
