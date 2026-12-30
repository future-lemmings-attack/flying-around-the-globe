import js from "@eslint/js";
import globals from "globals";
import tsParser from "@typescript-eslint/parser";
import tsPlugin from "@typescript-eslint/eslint-plugin";

export default [
  {
    ignores: ["node_modules/**", "dist/**", "coverage/**", ".wrangler/**"],
  },

  js.configs.recommended,

  // TypeScript fájlok
  {
    files: ["**/*.ts"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
      },
    },
    plugins: {
      "@typescript-eslint": tsPlugin,
    },
    rules: {
      ...tsPlugin.configs.recommended.rules,
      // A TypeScript típusait a tsc ellenőrzi.
      "no-undef": "off",
    },
  },

  // Böngészős JavaScript
  {
    files: ["src/**/*.js"],
    languageOptions: {
      globals: globals.browser,
    },
  },

  // Node.js környezet
  {
    files: ["tests/**/*.js"],
    languageOptions: {
      globals: globals.node,
    },
  },
];
