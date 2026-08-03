import { defineConfig } from "vitest/config";

export default defineConfig({
  esbuild: {
    tsconfigRaw: {
      compilerOptions: {
        experimentalDecorators: false,
        target: "es2022",
        useDefineForClassFields: true,
      },
    },
  },
  test: {
    include: ["src/esm/**/*.test.ts", "src/esm/**/__tests__/**/*.test.ts"],
    environment: "node",
  },
});
