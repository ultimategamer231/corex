#!/usr/bin/env node
// Writes apps/<app>/.env.local and .env.production.local for a local schema, with
// the local Supabase stack's development keys (never real ones). Next.js reads
// these files for `dev`, `build` and `start`; both are git-ignored.
//   node scripts/school-env.mjs --schema dev_school [--edition college]
//   node scripts/school-env.mjs --app finance --schema dev_finance
//   node scripts/school-env.mjs --app admin --schema dev_admin
//   node scripts/school-env.mjs --app tools --schema dev_admin   (the accounts are in Corex Admin's schema)
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: { schema: { type: "string" }, edition: { type: "string" }, app: { type: "string" } },
});
const app = values.app ?? "school";
const PORTS = {
  school: 3001,
  finance: 3003,
  clinic: 3002,
  admin: 3008,
  loyalty: 3010,
  church: 3012,
  hotel: 3015,
  tools: 3022,
};
if (!(app in PORTS)) {
  console.error("--app must be school, finance, clinic, loyalty, church, hotel, tools or admin");
  process.exit(2);
}
if (!values.schema || !/^[a-z][a-z0-9_]{2,62}$/.test(values.schema)) {
  console.error(
    "Usage: node scripts/school-env.mjs --schema <name> [--app school|finance|clinic|loyalty|church|hotel|tools|admin] [--edition college|highschool]",
  );
  process.exit(2);
}
const keys = spawnSync("node", ["scripts/supabase-local.mjs", "keys"], { encoding: "utf8" });
if (keys.status !== 0) {
  process.stderr.write(keys.stderr);
  process.exit(keys.status ?? 1);
}
const local = JSON.parse(keys.stdout);
const env = [
  "# Written by scripts/school-env.mjs for the local Supabase stack. Do not commit.",
  `NEXT_PUBLIC_SUPABASE_URL=${local.API_URL}`,
  // Corex Tools talks to the database from the server only.
  ...(app === "tools" ? [] : [`NEXT_PUBLIC_SUPABASE_ANON_KEY=${local.ANON_KEY}`]),
  `SUPABASE_SERVICE_ROLE_KEY=${local.SERVICE_ROLE_KEY}`,
  `NEXT_PUBLIC_DB_SCHEMA=${values.schema}`,
  ...(app === "admin"
    ? [
        `NEXT_PUBLIC_ADMIN_URL=http://localhost:${PORTS[app]}`,
        "CLIENT_EMAIL_ENABLED=false",
        "TRUSTED_DEVICE_SECRET=local-development-trusted-device-secret-0123456789",
      ]
    : app === "tools"
      ? []
      : [
          `NEXT_PUBLIC_STORAGE_BUCKET=${values.schema}`,
          ...(app === "school" ? [`EDITION=${values.edition ?? "college"}`] : []),
          "DEMO_MODE=false",
          `APP_URL=http://localhost:${PORTS[app]}`,
        ]),
  "",
].join("\n");
for (const file of [".env.local", ".env.production.local"])
  writeFileSync(join("apps", app, file), env);
console.log(`Wrote apps/${app}/.env.local and .env.production.local for ${values.schema}`);
