// The Business Hub's guides and calculators. Templates and handbooks are published in
// Corex Admin instead (docs/business-hub-plan.md, section 4).
import type { HubTool } from "@/lib/hub/types";

export const codeTools: HubTool[] = [
  {
    slug: "usd-and-lrd-cashbook",
    type: "guide",
    title: "How to maintain a USD and LRD cashbook",
    line: "Record both currencies without mixing them.",
    words: "money exchange rate shop business cash currency dollars drawer daily count",
    job: "currencies",
    priceCents: 0,
    updated: "2026-12-24",
    art: { kind: "currencies" },
  },
  {
    slug: "start-a-susu-business",
    type: "guide",
    title: "How to start and manage a susu business",
    line: "Rules, records and payouts, step by step.",
    words: "savings group club members contribution payout collector",
    job: "susu",
    priceCents: 0,
    updated: "2026-12-24",
    art: { kind: "round" },
  },
  {
    slug: "tuition-collection",
    type: "guide",
    title: "How schools can improve tuition collection",
    line: "Follow up on fees and match every payment.",
    words: "school fees arrears receipts students parents balance",
    job: "fees",
    priceCents: 0,
    updated: "2026-12-24",
    art: { kind: "receipt" },
  },
  {
    slug: "loan-calculator",
    type: "calculator",
    title: "Loan repayment calculator",
    line: "Every payment, with flat and reducing interest.",
    words: "borrow lend lending microfinance credit interest monthly",
    job: "susu",
    priceCents: 0,
    updated: "2026-12-24",
    art: { kind: "number", value: "$92.30", caption: "a month on a $500 loan" },
  },
  {
    slug: "plan-cost",
    type: "calculator",
    title: "Managed or Handover cost calculator",
    line: "What Corex software costs over the years.",
    words: "price prices hosting software plan compare server",
    job: null,
    priceCents: 0,
    updated: "2026-12-24",
    art: { kind: "number", value: "3 years", caption: "of hosting and support, compared" },
  },
];

/** A guide or calculator by its address; a wrong one stops the build. */
export function codeTool(slug: string): HubTool {
  const tool = codeTools.find((t) => t.slug === slug);
  if (!tool) throw new Error(`No guide or calculator at /hub/${slug}`);
  return tool;
}
