import { defineConfig } from "vitest/config"
import path from "path"

export default defineConfig({
  test: {
    environment: "node",
    globals: false,
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      include: ["src/**/*.ts"],
      exclude: ["src/tests/**", "src/index.ts", "src/workers/**"],
    },
  },
  resolve: {
    alias: {
      "@myapp/types": path.resolve(__dirname, "../../packages/types/src/index.ts"),
    },
  },
})
