import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { react } from "@digitalcanopy/eslint-config/react";
import { staged } from "@digitalcanopy/eslint-config/staged";

// Ecosystem lint rollout migration (2026-12): eslint-config-next composition
// preserved, shared strict config layered in, staged burndown last so its
// severities win. Ratchet lives in the lint script (--max-warnings N).
// Explicit react version: eslint-plugin-react 7.x crashes on eslint 10
// during version detection (context.getFilename removal) — pinning bypasses
// detection entirely. Documented in docs/sunshade-docs lint-toolchain.
const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  ...react,
  staged,
  {
    settings: { react: { version: "19.2.4" } },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "supabase/**",
  ]),
]);

export default eslintConfig;
