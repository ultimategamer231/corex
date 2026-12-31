import { Tabs } from "@/components/tabs";
import { partState } from "@/lib/parts";
import { words } from "@/words";

const W = words.kept;

/** Sales tax, and tax kept back from suppliers where the business has that part. */
export async function TaxTabs({ here }: { here: "/taxes" | "/taxes/kept" }) {
  if ((await partState("kept_tax")) === "off") return null;
  return (
    <Tabs
      label={W.tabs}
      here={here}
      tabs={[
        { href: "/taxes", label: W.sales },
        { href: "/taxes/kept", label: W.title },
      ]}
    />
  );
}
