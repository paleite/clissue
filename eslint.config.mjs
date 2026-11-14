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
  ...tseslintConfigs.recommended,
  ...tseslintConfigs.recommendedTypeChecked,
  {
    files: ["**/*.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.es2021,
      },
      parserOptions: {
        projectService: {
          allowDefaultProject: [
            "*.config.{js,cjs,mjs,ts}",
            "eslint.config.mjs",
            "vitest.config.mjs",
          ],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  {
    files: ["src/tui/**/*.{jsx,tsx}"],
    ...reactPlugin.configs.flat.recommended,
    languageOptions: {
      ...reactPlugin.configs.flat.recommended.languageOptions,
    },
    settings: {
      react: {
        version: "detect",
      },
    },
  },
  reactPlugin.configs.flat["jsx-runtime"],
  {
    files: ["src/tui/**/*.{jsx,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },

  importX.flatConfigs.recommended,
  importX.flatConfigs.typescript,
  {
    settings: {
      "import-x/resolver-next": [
        createTypeScriptImportResolver({
          alwaysTryTypes: true,
          project: "tsconfig.json",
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
      "@typescript-eslint/no-unused-vars": "off",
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

  prettier,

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
      "import-x/extensions": ["error", "never", { json: "always" }],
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
    files: ["**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
    rules: { "import-x/first": "off" },
  },

  {
    files: ["**/*.config.{js,mjs,cjs,ts,mts,cts}"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
      "import-x/no-default-export": "off",
    },
  },
]);
