import { execFileSync } from "node:child_process";
import { test as setup } from "@playwright/test";
import { SCHEMA } from "./helpers";

// A second fixture hotel (local Supabase): its front desk works without internet.
setup("seed the Hotel fixture for work without internet", () => {
  execFileSync(
    "node",
    ["packages/db/src/cli/fixture.ts", "--schema", SCHEMA, "--product", "hotel"],
    { stdio: "inherit" },
  );
});
