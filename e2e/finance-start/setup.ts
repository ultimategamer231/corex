import { execFileSync } from "node:child_process";
import { test as setup } from "@playwright/test";
import { SCHEMA } from "./helpers";

// A new client's schema (local Supabase): people, but no books yet.
setup("seed a Finance client without books", () => {
  execFileSync(
    "node",
    ["packages/db/src/cli/fixture.ts", "--schema", SCHEMA, "--product", "finance-start"],
    { stdio: "inherit" },
  );
});
