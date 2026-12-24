import { execFileSync } from "node:child_process";
import { test as setup } from "@playwright/test";

// Rebuilds the Loyalty demo (demo_loyalty on the local stack) before the demo tests.
setup("seed the Loyalty demo", () => {
  execFileSync("node", ["packages/db/src/cli/demo-seed.ts", "--demo", "loyalty"], {
    stdio: "inherit",
  });
});
