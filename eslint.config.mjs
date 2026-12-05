// @ts-check
import eslint from "@eslint/js";
import vitest from "@vitest/eslint-plugin";
import { defineConfig } from "eslint/config";
import prettier from "eslint-config-prettier";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import { importX } from "eslint-plugin-import-x";
import pluginPromise from "eslint-plugin-promise";
import reactPlugin from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import unusedImports from "eslint-plugin-unused-imports";
import globals from "globals";
import { configs as tseslintConfigs } from "typescript-eslint";

export default defineConfig([
  { ignores: ["**/coverage/**", "**/dist/**", "**/node_modules/**"] },

  eslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    extends: [tseslintConfigs.recommended, tseslintConfigs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
  },
  {
    files: ["**/*.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.es2021,
      },
    },
  },

  {
    files: ["src/tui/**/*.{jsx,tsx}"],
    extends: [reactPlugin.configs.flat.recommended, reactPlugin.configs.flat["jsx-runtime"]],
    languageOptions: {
      ...reactPlugin.configs.flat.recommended.languageOptions,
    },
    rules: {
      // TypeScript owns the prop contract in TSX.
      "react/prop-types": "off",
    },
    settings: {
      react: {
        version: "detect",
      },
    },
  },
  {
    files: ["src/tui/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },

  importX.flatConfigs.recommended,
  { files: ["**/*.{ts,tsx,mts,cts}"], extends: [importX.flatConfigs.typescript] },
  {
    settings: {
      "import-x/resolver-next": [
        createTypeScriptImportResolver({
          alwaysTryTypes: true,
          project: import.meta.dirname + "/tsconfig.json",
          bun: false,
        }),
      ],
    },
  },

  // NOTE: eslint-plugin-promise is not properly typed.
  // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
  pluginPromise.configs["flat/recommended"],

  {
    plugins: {
      "simple-import-sort": simpleImportSort,
    },
    rules: {
      "simple-import-sort/imports": "warn",
      "simple-import-sort/exports": "warn",
    },
  },

  {
    plugins: {
      "unused-imports": unusedImports,
    },
    rules: {
      // Unused-imports owns both unused symbols and import-only autofix.
      "no-unused-vars": "off",
      "unused-imports/no-unused-imports": "error",
      "unused-imports/no-unused-vars": [
        "warn",
        {
          vars: "all",
          varsIgnorePattern: "^_",
          args: "after-used",
          argsIgnorePattern: "^_",
        },
      ],
    },
  },

  {
    ...vitest.configs.recommended,
    files: ["**/*.{test,spec}.{ts,tsx,js,jsx}", "tests/**/*.ts"],
    rules: {
      ...vitest.configs.recommended.rules,
      "vitest/no-focused-tests": "error",
    },
  },


  {
    files: ["**/*.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
    rules: {
      curly: ["warn", "all"],
      eqeqeq: "error",
      "object-shorthand": "warn",
      "padding-line-between-statements": [
        "warn",
        { blankLine: "always", prev: "*", next: "return" },
      ],
      "import-x/no-duplicates": "error",
    },
  },

  {
    files: ["**/*.{ts,mts,cts,tsx}"],
    rules: {
      // NodeNext requires explicit `.js` (or `.json`) extensions on relative imports.
      "import-x/extensions": ["error", "always", { ignorePackages: true }],
    },
  },

  {
    files: ["**/*.{ts,mts,cts,tsx}"],
    rules: {
      // Unused-imports is the sole unused symbol diagnostic owner.
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/consistent-type-imports": "warn",
      "no-shadow": "off",
      "@typescript-eslint/no-shadow": "error",
      "@typescript-eslint/prefer-nullish-coalescing": "error",
      "@typescript-eslint/no-unnecessary-condition": "error",
      "no-return-await": "off",
      "@typescript-eslint/return-await": [
        "error",
        "error-handling-correctness-only",
      ],
    },
  },

  {
    files: ["src/**/*.{ts,tsx}"],
    rules: { "import-x/no-default-export": "warn" },
  },
  {
    files: ["**/*.{test,spec}.{ts,tsx,mts,cts}", "tests/**/*.ts"],
    rules: {
      // Fixtures can intentionally exercise invalid input shapes.
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
  {
    files: ["**/*.config.{ts,mts,cts}"],
    rules: {
      // Tooling may require CommonJS interop.
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  prettier,
]);
