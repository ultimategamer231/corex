import { execFileSync } from "node:child_process";
import { test as setup } from "@playwright/test";
import { SCHEMA } from "./helpers";

// Rebuilds the Hotel fixture schema (local Supabase) before the Hotel tests.
setup("seed the Hotel fixture", () => {
  execFileSync(
    "node",
    ["packages/db/src/cli/fixture.ts", "--schema", SCHEMA, "--product", "hotel"],
    { stdio: "inherit" },
  );
});
