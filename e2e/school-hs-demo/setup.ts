import { execFileSync } from "node:child_process";
import { test as setup } from "@playwright/test";

// Rebuilds the High School demo (demo_highschool on the local stack) before the demo tests.
setup("seed the High School demo", () => {
  execFileSync("node", ["packages/db/src/cli/demo-seed.ts", "--demo", "highschool"], {
    stdio: "inherit",
  });
});
