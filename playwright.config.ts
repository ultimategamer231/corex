import { generateKeyPairSync } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end and accessibility tests. Run after `pnpm build`:
 *   pnpm test:e2e                 all apps
 *   pnpm test:e2e --project=web   one app
 * School, Finance and Clinic run against the local Supabase stack: `pnpm db:local:start`,
 * then `node scripts/school-env.mjs --schema e2e_school`,
 * `node scripts/school-env.mjs --app finance --schema e2e_finance` and
 * `node scripts/school-env.mjs --app clinic --schema e2e_clinic` and
 * `node scripts/school-env.mjs --app loyalty --schema e2e_loyalty` and
 * `node scripts/school-env.mjs --app church --schema e2e_church` and
 * `node scripts/school-env.mjs --app hotel --schema e2e_hotel` and
 * `node scripts/school-env.mjs --app tools --schema e2e_tools` and
 * `node scripts/school-env.mjs --app admin --schema e2e_admin` before building.
 * Their setup projects rebuild those schemas with fixture data before the tests.
 */
type App = {
  name: string;
  port: number;
  testDir: string;
  /** Workspace package that serves it; defaults to @corex/<name>. */
  app?: string;
  env?: Record<string, string>;
};

const FAKE_ADMIN = { COREX_ADMIN_URL: "http://127.0.0.1:4791" };

const apps: App[] = [
  // The website keeps quote requests in memory under test instead of Supabase, and shows
  // made-up files in the Business Hub (apps/web/lib/hub/memory-store.ts).
  {
    name: "web",
    port: 3000,
    testDir: "e2e/web",
    env: { LEAD_STORE: "memory", HUB_STORE: "memory" },
  },
  { name: "school", port: 3001, testDir: "e2e/school" },
  // The same School build in the High School edition (EDITION is read at run time).
  {
    name: "school-hs",
    port: 3004,
    testDir: "e2e/school-hs",
    app: "school",
    env: { EDITION: "highschool" },
  },
  // The College build as a public demo: demo mode on the seeded demo_college schema.
  {
    name: "school-demo",
    port: 3005,
    testDir: "e2e/school-demo",
    app: "school",
    env: {
      DEMO_MODE: "true",
      DB_SCHEMA: "demo_college",
    },
  },
  // The same build as the High School demo on the seeded demo_highschool schema.
  {
    name: "school-hs-demo",
    port: 3009,
    testDir: "e2e/school-hs-demo",
    app: "school",
    env: { DEMO_MODE: "true", DB_SCHEMA: "demo_highschool", EDITION: "highschool" },
  },
  { name: "clinic", port: 3002, testDir: "e2e/clinic" },
  // The Clinic build as its public demo on the seeded demo_clinic schema.
  {
    name: "clinic-demo",
    port: 3007,
    testDir: "e2e/clinic-demo",
    app: "clinic",
    env: { DEMO_MODE: "true", DB_SCHEMA: "demo_clinic" },
  },
  // The Clinic build for a hospital whose subscription ended: first it can only be looked at
  // (this server), then it is closed (port 3021, below). e2e/clinic-ended/fake-admin.mjs
  // answers for Corex Admin.
  {
    name: "clinic-ended",
    port: 3020,
    testDir: "e2e/clinic-ended",
    app: "clinic",
    env: { ...FAKE_ADMIN, COREX_SYSTEM_ID: "00000000-0000-4000-8000-000000000001" },
  },
  // With the books on a device, which clients get with release 2 (docs/finance-plan.md, F11).
  {
    name: "finance",
    port: 3003,
    testDir: "e2e/finance",
    env: {
      // Emails go to a small server of the test, and nowhere else (e2e/finance/buying.spec.ts).
      RESEND_API_KEY: "not-a-real-key",
      EMAIL_FROM: "Corex <books@example.com>",
      EMAIL_TEST_SERVER: "http://127.0.0.1:4795",
      // A bank that only exists in the test (e2e/finance/bank.spec.ts).
      BANK_PRETEND_URL: "http://127.0.0.1:4796",
      // A payment company that only exists in the test (e2e/finance/paying.spec.ts).
      PAY_PRETEND_URL: "http://127.0.0.1:4797",
      BANK_KEYS_SECRET: "only-for-the-browser-tests-0123456789",
      CRON_SECRET: "only-for-the-browser-tests",
      DAY_TOTALS_SECRET: "only-for-the-browser-tests",
    },
  },
  { name: "loyalty", port: 3010, testDir: "e2e/loyalty" },
  // The Loyalty build as its public demo on the seeded demo_loyalty schema.
  {
    name: "loyalty-demo",
    port: 3011,
    testDir: "e2e/loyalty-demo",
    app: "loyalty",
    env: {
      DEMO_MODE: "true",
      DB_SCHEMA: "demo_loyalty",
      // The address in its QR codes.
      APP_URL: "http://localhost:3011",
    },
  },
  { name: "church", port: 3012, testDir: "e2e/church" },
  // The same Church build for a church with three branches.
  {
    name: "church-branches",
    port: 3013,
    testDir: "e2e/church-branches",
    app: "church",
    env: { DB_SCHEMA: "e2e_church_branches", APP_URL: "http://localhost:3013" },
  },
  // The Church build as its public demo on the seeded demo_church schema.
  {
    name: "church-demo",
    port: 3014,
    testDir: "e2e/church-demo",
    app: "church",
    env: { DEMO_MODE: "true", DB_SCHEMA: "demo_church", APP_URL: "http://localhost:3014" },
  },
  { name: "hotel", port: 3015, testDir: "e2e/hotel" },
  // The Hotel build as its public demo on the seeded demo_hotel schema.
  {
    name: "hotel-demo",
    port: 3016,
    testDir: "e2e/hotel-demo",
    app: "hotel",
    env: { DEMO_MODE: "true", DB_SCHEMA: "demo_hotel", APP_URL: "http://localhost:3016" },
  },
  // The same Hotel build for a front desk that loses the internet, in a hotel of its own: the
  // rooms its computer keeps would be missing in the other tests.
  {
    name: "hotel-offline",
    port: 3017,
    testDir: "e2e/hotel-offline",
    app: "hotel",
    env: { DB_SCHEMA: "e2e_hotel_offline", APP_URL: "http://localhost:3017" },
  },
  // The Hotel build after its subscription ended, as clinic-ended above; closed on port 3019.
  {
    name: "hotel-ended",
    port: 3018,
    testDir: "e2e/hotel-ended",
    app: "hotel",
    env: { ...FAKE_ADMIN, COREX_SYSTEM_ID: "00000000-0000-4000-8000-000000000001" },
  },
  // Corex Tools (docs/tools-plan.md): no database for the tools themselves. The free
  // accounts use the e2e_tools schema and a stand-in for the email service.
  {
    name: "tools",
    port: 3022,
    testDir: "e2e/tools",
    env: {
      RESEND_API_KEY: "e2e-only",
      EMAIL_FROM: "Corex Tools <tools@example.com>",
      EMAIL_TEST_SERVER: "http://127.0.0.1:4792",
    },
  },
  // Corex Admin (SPEC-ADMIN.md) on the e2e_admin fixture schema; the test-only cron
  // secret lets e2e/admin/operations.spec.ts call the daily check.
  {
    name: "admin",
    port: 3008,
    testDir: "e2e/admin",
    env: {
      CRON_SECRET: "e2e-only-cron-secret-not-for-real-use-000",
      DEMO_VISITS_SECRET: "e2e-only-demo-visits-secret-not-for-real-0",
      LEAD_NOTIFY_SECRET: "e2e-only-lead-notify-secret-not-for-real-0",
      // A key made for this run, and a stand-in for Firebase (e2e/admin/fake-firebase.mjs).
      FCM_SERVICE_ACCOUNT: JSON.stringify({
        project_id: "corex-e2e",
        client_email: "push@corex-e2e.iam.gserviceaccount.com",
        private_key: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({
          type: "pkcs8",
          format: "pem",
        }),
      }),
      FCM_TEST_SERVER: "http://127.0.0.1:4790",
    },
  },
  // The same Finance build for a new client, whose owner answers the first questions.
  {
    name: "finance-start",
    port: 3023,
    testDir: "e2e/finance-start",
    app: "finance",
    env: { DB_SCHEMA: "e2e_finance_start", APP_URL: "http://localhost:3023" },
  },
  // The Finance build as its public demo on the seeded demo_finance schema.
  {
    name: "finance-demo",
    port: 3006,
    testDir: "e2e/finance-demo",
    app: "finance",
    env: { DEMO_MODE: "true", DB_SCHEMA: "demo_finance" },
  },
];

/** Projects that use the fixture of another one. */
const SHARED_SETUP: Record<string, string> = {
  "school-hs": "school",
  "clinic-ended": "clinic",
  "hotel-ended": "hotel",
};

const setupOf = (app: App) => `${SHARED_SETUP[app.name] ?? app.name}-setup`;
const hasSetup = (app: App) => app.name !== "web";

const ci = Boolean(process.env.CI);

/** Projects named with --project on the command line; empty means all. */
function selectedProjects(argv: string[]): string[] {
  return argv.flatMap((arg, i) => {
    if (arg.startsWith("--project=")) return [arg.slice("--project=".length)];
    if (arg === "--project") return argv[i + 1] ? [argv[i + 1] as string] : [];
    return [];
  });
}

const selected = selectedProjects(process.argv);
const servedApps = apps.filter((app) => selected.length === 0 || selected.includes(app.name));

export default defineConfig({
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  workers: ci ? 2 : undefined,
  reporter: ci ? [["list"], ["html", { open: "never" }]] : "list",
  outputDir: "test-results",
  use: {
    ...devices["Desktop Chrome"],
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    // After the admin's fixture when both run: rebuilding one schema while the other
    // deletes its users fails ("relation does not exist").
    {
      name: "school-setup",
      testDir: "e2e/school",
      testMatch: /setup\.ts$/,
      dependencies: servedApps.some((app) => app.name === "admin") ? ["admin-setup"] : [],
    },
    // After the fixture: a demo reset locks its tables, which delays deleting fixture users.
    {
      name: "school-demo-setup",
      testDir: "e2e/school-demo",
      testMatch: /setup\.ts$/,
      dependencies: ["school-setup"],
    },
    {
      name: "school-hs-demo-setup",
      testDir: "e2e/school-hs-demo",
      testMatch: /setup\.ts$/,
      dependencies: ["school-demo-setup"],
    },
    // Setups run one after another: a demo reset locks its tables, which delays
    // deleting another fixture's users.
    {
      name: "finance-setup",
      testDir: "e2e/finance",
      testMatch: /setup\.ts$/,
      dependencies: ["school-hs-demo-setup"],
    },
    {
      name: "finance-start-setup",
      testDir: "e2e/finance-start",
      testMatch: /setup\.ts$/,
      dependencies: ["finance-setup"],
    },
    {
      name: "finance-demo-setup",
      testDir: "e2e/finance-demo",
      testMatch: /setup\.ts$/,
      dependencies: ["finance-start-setup"],
    },
    {
      name: "clinic-setup",
      testDir: "e2e/clinic",
      testMatch: /setup\.ts$/,
      dependencies: ["finance-demo-setup"],
    },
    {
      name: "admin-setup",
      testDir: "e2e/admin",
      testMatch: /setup\.ts$/,
      use: { baseURL: "http://localhost:3008" },
    },
    {
      name: "clinic-demo-setup",
      testDir: "e2e/clinic-demo",
      testMatch: /setup\.ts$/,
      dependencies: ["clinic-setup"],
    },
    {
      name: "loyalty-setup",
      testDir: "e2e/loyalty",
      testMatch: /setup\.ts$/,
      dependencies: ["clinic-demo-setup"],
    },
    {
      name: "loyalty-demo-setup",
      testDir: "e2e/loyalty-demo",
      testMatch: /setup\.ts$/,
      dependencies: ["loyalty-setup"],
    },
    {
      name: "church-setup",
      testDir: "e2e/church",
      testMatch: /setup\.ts$/,
      dependencies: ["loyalty-demo-setup"],
    },
    {
      name: "church-branches-setup",
      testDir: "e2e/church-branches",
      testMatch: /setup\.ts$/,
      dependencies: ["church-setup"],
    },
    {
      name: "church-demo-setup",
      testDir: "e2e/church-demo",
      testMatch: /setup\.ts$/,
      dependencies: ["church-branches-setup"],
    },
    {
      name: "hotel-setup",
      testDir: "e2e/hotel",
      testMatch: /setup\.ts$/,
      dependencies: ["church-demo-setup"],
    },
    {
      name: "hotel-offline-setup",
      testDir: "e2e/hotel-offline",
      testMatch: /setup\.ts$/,
      dependencies: ["hotel-setup"],
    },
    {
      name: "hotel-demo-setup",
      testDir: "e2e/hotel-demo",
      testMatch: /setup\.ts$/,
      dependencies: ["hotel-offline-setup"],
    },
    {
      name: "tools-setup",
      testDir: "e2e/tools",
      testMatch: /setup\.ts$/,
      use: { baseURL: "http://localhost:3022" },
      // After the others when they run too: deleting their users looks into this schema.
      dependencies: servedApps.some((app) => !["web", "tools"].includes(app.name))
        ? ["hotel-demo-setup"]
        : [],
    },
    ...apps.map((app) => ({
      name: app.name,
      testDir: app.testDir,
      use: { baseURL: `http://localhost:${app.port}` },
      ...(hasSetup(app)
        ? {
            // Every fixture of this run comes first: building one makes the local database
            // reload, and a sign-in at that moment finds nobody there.
            dependencies: [...new Set([app, ...servedApps].filter(hasSetup).map(setupOf))],
            testIgnore: /setup\.ts$/,
          }
        : {}),
    })),
  ],
  // Start only the apps under test, so one app can be tested after building only that app.
  webServer: [
    ...servedApps.map((app) => ({
      command: `pnpm --filter @corex/${app.app ?? app.name} exec next start --port ${app.port}`,
      url: `http://localhost:${app.port}`,
      reuseExistingServer: !ci,
      timeout: 120_000,
      env: app.env ?? {},
    })),
    ...(servedApps.some((app) => app.name === "admin")
      ? [
          {
            command: "node e2e/admin/fake-firebase.mjs",
            url: "http://127.0.0.1:4790/sent",
            reuseExistingServer: false,
          },
        ]
      : []),
    ...(servedApps.some((app) => app.name.endsWith("-ended"))
      ? [
          {
            command: "node e2e/clinic-ended/fake-admin.mjs",
            url: "http://127.0.0.1:4791/",
            reuseExistingServer: false,
          },
        ]
      : []),
    ...(servedApps.some((app) => app.name === "hotel-ended")
      ? [
          {
            command: "pnpm --filter @corex/hotel exec next start --port 3019",
            url: "http://localhost:3019",
            reuseExistingServer: !ci,
            timeout: 120_000,
            env: { ...FAKE_ADMIN, COREX_SYSTEM_ID: "00000000-0000-4000-8000-000000000002" },
          },
        ]
      : []),
    ...(servedApps.some((app) => app.name === "clinic-ended")
      ? [
          {
            command: "pnpm --filter @corex/clinic exec next start --port 3021",
            url: "http://localhost:3021",
            reuseExistingServer: !ci,
            timeout: 120_000,
            env: { ...FAKE_ADMIN, COREX_SYSTEM_ID: "00000000-0000-4000-8000-000000000002" },
          },
        ]
      : []),
    ...(servedApps.some((app) => app.name === "tools")
      ? [
          {
            command: "node e2e/tools/fake-mail.mjs",
            url: "http://127.0.0.1:4792/sent",
            reuseExistingServer: !ci,
          },
        ]
      : []),
  ],
});
