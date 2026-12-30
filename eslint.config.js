import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["_site*/", "vendor/"] },
  js.configs.recommended,
  {
    files: ["assets/js/**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: { ...globals.browser, QP: "readonly" },
    },
    rules: {
      "no-unused-vars": ["warn", { args: "none" }],
      "no-empty": ["error", { allowEmptyCatch: true }],
    },
  },
  {
    files: ["scripts/**/*.mjs", "tests/**/*.js", "playwright.config.js"],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: "module",
      // browser: code that tests run inside the page
      globals: { ...globals.node, ...globals.browser },
    },
  },
];
