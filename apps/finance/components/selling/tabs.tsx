import { Tabs } from "@/components/tabs";
import { isReader, MANAGER } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";
import { words } from "@/words";

const W = words.selling;
const TABS = {
  invoices: "/invoices",
  quotes: "/invoices/quotes",
  repeating: "/invoices/repeating",
  reminders: "/invoices/reminders",
  creditNotes: "/invoices/credit-notes",
  items: "/invoices/items",
} as const;

/** The lists of selling. What repeats is for the office. */
export async function SellingTabs({ here }: { here: keyof typeof TABS }) {
  const { member } = await getSession();
  const office = memberHas(member, MANAGER);
  const reads = isReader(member.roles);
  return (
    <Tabs
      label={W.tabs}
      here={TABS[here]}
      tabs={(Object.keys(TABS) as (keyof typeof TABS)[])
        .filter((name) => office || (name !== "repeating" && !(name === "reminders" && reads)))
        .map((name) => ({ href: TABS[name], label: W.tab[name] }))}
    />
  );
}
