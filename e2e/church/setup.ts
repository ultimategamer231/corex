import { execFileSync } from "node:child_process";
import { test as setup } from "@playwright/test";
import { SCHEMA } from "./helpers";

// Rebuilds the Church fixture schema (local Supabase) before the Church tests.
setup("seed the Church fixture", () => {
  execFileSync(
    "node",
    ["packages/db/src/cli/fixture.ts", "--schema", SCHEMA, "--product", "church"],
    { stdio: "inherit" },
  );
});
