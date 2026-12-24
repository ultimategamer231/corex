import type { HubStore } from "./store";
import type { HubFileTool, HubLink } from "./types";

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
  pictures: ["Balances", "Payments"].map((name, i) => ({
    id: `${slug}-${i}`,
    name,
    alt: `The ${name.toLowerCase()} sheet with invented names and amounts`,
    src: ["/screens/school-fees.webp", "/screens/finance-overview.webp"][i] ?? "",
    width: 1600,
    height: 1000,
  })),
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

const draft = tool(
  "draft-tool",
  "A draft tool",
  "Nobody sees this before it is published.",
  "",
  null,
  {},
);

/** A made-up personal link in each state: 43 characters, as a real one has. */
export function testToken(state: HubLink["state"] | "preview", use = ""): string {
  return `test-${state}-${use}`.padEnd(43, "x").slice(0, 43);
}

const used = new Map<string, number>();
const DOWNLOADS = 5;

function savedLink(token: string): HubLink | null {
  const state = /^test-(ready|used|expired|refunded)-/.exec(token)?.[1] as
    HubLink["state"] | undefined;
  if (!state) return null;
  const left = state === "used" ? 0 : DOWNLOADS - (used.get(token) ?? 0);
  return {
    state: state === "ready" && left <= 0 ? "used" : state,
    number: "BH-26-12-001",
    title: "Multi-currency cashbook",
    expiresAt: new Date(Date.now() + 6 * 86_400_000).toISOString(),
    left: Math.max(0, left),
  };
}

const file = (slug: string) => `https://files.example.test/${slug}.xlsx`;

export function memoryHubStore(): HubStore {
  return {
    published: () => Promise.resolve(published),
    preview: (token) => Promise.resolve(token === testToken("preview") ? draft : null),
    picture: () => Promise.resolve(null),
    freeDownload: (slug) =>
      Promise.resolve(
        published.some((t) => t.slug === slug && t.priceCents === 0) ? file(slug) : null,
      ),
    link: (token) => Promise.resolve(savedLink(token)),
    spendLink: (token) => {
      if (savedLink(token)?.state !== "ready") return Promise.resolve(null);
      used.set(token, (used.get(token) ?? 0) + 1);
      return Promise.resolve(file("multi-currency-cashbook"));
    },
    allow: () => Promise.resolve(true),
  };
}
