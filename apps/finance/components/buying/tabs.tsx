import { Tabs } from "@/components/tabs";
import { MANAGER } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";
import { words } from "@/words";

const W = words.buying;

/** The lists of buying, for the office; staff have only the bills. */
export async function BuyingTabs({ here }: { here: "/bills" | "/bills/repeating" }) {
  const { member } = await getSession();
  if (!memberHas(member, MANAGER)) return null;
  return (
    <Tabs
      label={W.tabs}
      here={here}
      tabs={[
        { href: "/bills", label: W.tab.bills },
        { href: "/bills/repeating", label: W.tab.repeating },
      ]}
    />
  );
}
