import fs from "node:fs";
import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const migrationsPath = path.join(import.meta.dirname, "migrations");
  const migrations = await readD1Migrations(migrationsPath);
  const hasDevVars = fs.existsSync(path.join(import.meta.dirname, ".dev.vars"));

  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.toml" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            AUTO_HYDRATE_QURAN: "false",
            ...(hasDevVars
              ? {}
              : {
                  SESSION_SECRET: "vitest-local-session-secret-0123456789abcdef",
                  ADMIN_EMAIL: "test-admin@amilussalihat.org",
                  ADMIN_PASSWORD: "VitestAdminPassword123!",
                }),
          },
        },
      }),
    ],
  };
});
