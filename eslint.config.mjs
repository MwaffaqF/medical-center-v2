import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Pages and components never touch the database directly; they call server/ functions.
    files: ["app/**", "components/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/server/db/client",
                "**/server/db/client",
                "@prisma/client",
                "@prisma/client/*",
                "@/generated/prisma",
                "@/generated/prisma/*",
                "**/generated/prisma",
                "**/generated/prisma/*",
              ],
              message: "Pages and components must not import the database client; call a server/ function instead.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Third-party skill files (bundled scripts), not app code.
    ".claude/**",
  ]),
]);

export default eslintConfig;
