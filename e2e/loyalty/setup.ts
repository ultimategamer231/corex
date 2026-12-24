import { execFileSync } from "node:child_process";
import { test as setup } from "@playwright/test";
import { SCHEMA } from "./helpers";

// Rebuilds the Loyalty fixture schema (local Supabase) before the Loyalty tests.
setup("seed the Loyalty fixture", () => {
  execFileSync(
    "node",
    ["packages/db/src/cli/fixture.ts", "--schema", SCHEMA, "--product", "loyalty"],
    { stdio: "inherit" },
  );
});
