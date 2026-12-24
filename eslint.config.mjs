import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import tseslint from "typescript-eslint";
import stylistic from "@stylistic/eslint-plugin";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,

  // worker/ and e2e/ are deliberately NOT ignored: they were, and 834 errors
  // (incl. real `any`-unsafety in the SW message handler) accumulated unseen —
  // the same blind spot the root tsconfig had for typechecking. `projectService`
  // resolves both via their own tsconfig.json, so no extra config is needed.
  // The E2E run creates and deletes its directories while a commit may be linting: a directory that
  // vanishes mid-walk crashes ESLint with ENOENT.
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".test-notes-*/**",
    "e2e/test-results/**",
    "e2e/playwright-report/**",
  ]),

  ...tseslint.configs.strictTypeChecked.map((cfg) => ({
    ...cfg,
    files: ["**/*.ts", "**/*.tsx", "**/*.mts"],
  })),
  ...tseslint.configs.stylisticTypeChecked.map((cfg) => ({
    ...cfg,
    files: ["**/*.ts", "**/*.tsx", "**/*.mts"],
  })),

  {
    files: ["**/*.ts", "**/*.tsx", "**/*.mts"],
    plugins: { "@stylistic": stylistic },
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // --- TypeScript strict overrides ---
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      "@typescript-eslint/consistent-type-definitions": ["error", "interface"],
      "@typescript-eslint/no-import-type-side-effects": "error",
      "@typescript-eslint/no-unnecessary-condition": "error",
      "@typescript-eslint/prefer-nullish-coalescing": "error",
      "@typescript-eslint/prefer-optional-chain": "error",
      "@typescript-eslint/strict-boolean-expressions": [
        "error",
        {
          allowString: false,
          allowNumber: false,
          allowNullableObject: true,
        },
      ],
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": [
        "error",
        { checksVoidReturn: { attributes: false } },
      ],
      "@typescript-eslint/require-await": "error",
      "@typescript-eslint/return-await": ["error", "always"],
      "@typescript-eslint/naming-convention": [
        "error",
        {
          selector: "typeLike",
          format: ["PascalCase"],
        },
        {
          selector: "variable",
          format: ["camelCase", "UPPER_CASE", "PascalCase"],
          leadingUnderscore: "allow",
        },
        {
          selector: "function",
          format: ["camelCase", "PascalCase"],
        },
      ],

      // --- Core ESLint strict rules ---
      "no-console": ["warn", { allow: ["warn", "error"] }],
      eqeqeq: ["error", "always"],
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-param-reassign": "error",
      "no-return-assign": "error",
      "no-throw-literal": "error",
      "no-var": "error",
      "prefer-const": "error",
      "prefer-template": "error",
      "object-shorthand": "error",
      curly: ["error", "all"],
      "@stylistic/quotes": ["error", "single", { avoidEscape: true }],
      "@stylistic/brace-style": ["error", "1tbs"],
      "@stylistic/indent": ["error", 2],
      "@stylistic/padding-line-between-statements": [
        "error",
        { blankLine: "always", prev: "if", next: "*" },
      ],
      "no-nested-ternary": "error",
      "no-unneeded-ternary": "error",
      "no-duplicate-imports": "error",
      "no-self-compare": "error",
      "no-template-curly-in-string": "warn",

      // --- React ---
      "react/self-closing-comp": "error",
      "react/jsx-no-useless-fragment": ["error", { allowExpressions: true }],
      "react/jsx-curly-brace-presence": [
        "error",
        { props: "never", children: "never" },
      ],
      "react/jsx-boolean-value": ["error", "never"],
      "react/hook-use-state": "error",
    },
  },

  // Guards direct imports only: the share segment and the font-size menu/store it shares
  // with the app must not import from the authenticated area. Other shared modules the
  // share view uses (components/, hooks/, lib/) are not covered transitively.
  {
    files: ["app/share/**", "components/NoteFontSizeMenu.tsx", "lib/noteFontStore.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "(^|/)\\(app\\)/",
              message: "The public share view must not import from the authenticated area app/(app)/.",
            },
          ],
        },
      ],
    },
  },

  // The spec's own `test` would run in the machine's typeface: green on macOS, red in CI.
  {
    files: ["e2e/tests/**/*.{spec,test}.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@playwright/test",
              message: "Import from './fixtures' instead: it pins the typeface, so text widths match on macOS and the CI runner.",
            },
          ],
        },
      ],
    },
  },
]);

export default eslintConfig;
