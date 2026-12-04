import js from "@eslint/js";
import next from "@next/eslint-plugin-next";
import hooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import ts from "typescript-eslint";

export default defineConfig([
  globalIgnores([".next/**", "out/**", "next-env.d.ts"]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [js.configs.recommended, ...ts.configs.recommended,
      next.configs["core-web-vitals"], hooks.configs.flat.recommended],
  },
  {
    files: ["lib/server/evidence*.mjs", "scripts/evidence*.mjs"],
    extends: [js.configs.recommended],
  },
  {
    files: ["public/**/*.js"],
    extends: [js.configs.recommended],
    languageOptions: { globals: { document: "readonly" } },
  },
]);
