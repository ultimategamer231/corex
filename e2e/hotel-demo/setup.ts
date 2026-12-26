import { execFileSync } from "node:child_process";
import { test as setup } from "@playwright/test";

// Rebuilds the Hotel demo (demo_hotel on the local stack) before the demo tests.
setup("seed the Hotel demo", () => {
  setup.setTimeout(120_000);
  execFileSync("node", ["packages/db/src/cli/demo-seed.ts", "--demo", "hotel"], {
    stdio: "inherit",
  });
});
