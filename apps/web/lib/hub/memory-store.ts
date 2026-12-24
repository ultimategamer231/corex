import type { HubStore } from "./store";
import type { HubFileTool } from "./types";

// Made-up tools for development and the browser tests (HUB_STORE=memory). The real ones
// are published in Corex Admin.
const tool = (
  slug: string,
  title: string,
  line: string,
  words: string,
  job: HubFileTool["job"],
  more: Partial<HubFileTool>,
): HubFileTool => ({
  slug,
  type: "template",
  title,
  line,
  words,
  job,
  priceCents: 0,
  updated: "2026-12-20",
  art: { kind: "picture", src: "/screens/school-fees.webp" },
  description: "A test file made for the browser tests. It holds invented names and amounts.",
  inside: ["A sheet for settings", "A sheet for entries", "A report that adds everything up"],
  demo: null,
  pictures: [],
  file: { extension: "xlsx", bytes: 48_200 },
  ...more,
});

const published: HubFileTool[] = [
  tool(
    "tuition-tracker",
    "Tuition and arrears tracker",
    "Fees, payments and what each student still owes.",
    "school fees students excel receipts",
    "fees",
    { demo: "demo-school" },
  ),
  tool(
    "susu-tracker",
    "Susu contribution tracker",
    "Contributions, late payments and payout order.",
    "savings group excel",
    "susu",
    {},
  ),
  tool(
    "multi-currency-cashbook",
    "Multi-currency cashbook",
    "USD and LRD balances with monthly reports.",
    "money cash shop excel dollars exchange",
    "currencies",
    { priceCents: 900, demo: "demo-finance" },
  ),
];

export function memoryHubStore(): HubStore {
  return { published: () => Promise.resolve(published) };
}
