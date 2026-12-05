import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // eslint-config-next 16.4.6 ships eslint-plugin-react-hooks 7.1.1, which newly reports 17
  // existing effect patterns (all present before the upgrade). They are kept visible as
  // warnings so the dependency upgrade does not force unreviewed logic changes; fixing them
  // is tracked as a follow-up. Remove this override once they are resolved.
  {
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/immutability": "warn",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    
    // Testing artifacts:
    "playwright-report/**",
    "test-results/**",
    "blob-report/**",
    "coverage/**"
  ]),
]);

export default eslintConfig;
