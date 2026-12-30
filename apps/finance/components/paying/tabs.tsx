import { Tabs } from "@/components/tabs";
import { words } from "@/words";

const W = words.paying;

export function PayingTabs({ here }: { here: "/paying" | "/paying/details" }) {
  return (
    <Tabs
      label={W.tabs}
      here={here}
      tabs={[
        { href: "/paying", label: W.tab.runs },
        { href: "/paying/details", label: W.tab.details },
      ]}
    />
  );
}
