import { execFileSync } from "node:child_process";
import { test as setup } from "@playwright/test";
import { SCHEMA } from "./helpers";

// Rebuilds the fixture of a church with three branches (local Supabase).
setup("seed the Church fixture with branches", () => {
  execFileSync(
    "node",
    ["packages/db/src/cli/fixture.ts", "--schema", SCHEMA, "--product", "church-branches"],
    { stdio: "inherit" },
  );
});
