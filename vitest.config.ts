import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const appRoot = fileURLToPath(new URL(".", import.meta.url));
const emptyModuleAllowingServerOnlyImports = fileURLToPath(
  new URL("./node_modules/server-only/empty.js", import.meta.url),
);
const alias = {
  "~": appRoot,
  "server-only": emptyModuleAllowingServerOnlyImports,
};

const FIXED_TEST_TIME_ZONE = "Asia/Tokyo";
process.env.TZ = FIXED_TEST_TIME_ZONE;

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: {
          name: "node",
          environment: "node",
          include: [
            "lib/**/__tests__/**/*.test.ts",
            "server/**/__tests__/**/*.test.ts",
            "app/**/__tests__/**/*.test.ts",
          ],
        },
      },
      {
        resolve: { alias },
        test: {
          name: "client",
          environment: "jsdom",
          include: ["hooks/**/__tests__/**/*.test.ts"],
        },
      },
    ],
  },
});
