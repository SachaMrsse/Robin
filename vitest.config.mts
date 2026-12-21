import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // "server-only" throws outside Next's server runtime; tests run in Node.
      "server-only": path.resolve(import.meta.dirname, "src/test/server-only-stub.ts"),
    },
  },
  test: {
    environment: "node",
    // *.db.test.ts need a real, empty Postgres: `pnpm test:db` (CI starts one).
    include: process.env.ROBIN_DB_TESTS ? ["src/**/*.db.test.ts"] : ["src/**/*.test.ts"],
    exclude: process.env.ROBIN_DB_TESTS ? [] : ["src/**/*.db.test.ts", "node_modules/**"],
  },
});
