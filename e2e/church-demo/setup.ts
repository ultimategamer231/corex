import { execFileSync } from "node:child_process";
import { test as setup } from "@playwright/test";

// Rebuilds the Church demo (demo_church on the local stack) before the demo tests.
setup("seed the Church demo", () => {
  execFileSync("node", ["packages/db/src/cli/demo-seed.ts", "--demo", "church"], {
    stdio: "inherit",
  });
});
