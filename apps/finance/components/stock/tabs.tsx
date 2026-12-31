import { Tabs } from "@/components/tabs";
import { words } from "@/words";

const W = words.stock;
const HREF = {
  goods: "/stock",
  orders: "/stock/orders",
  deliveries: "/stock/deliveries",
  counts: "/stock/counts",
  changes: "/stock/changes",
} as const;
export type StockTab = keyof typeof HREF;

/** Staff take in what was ordered; the orders themselves have prices and stay with the office. */
export const StockTabs = ({ here, costs }: { here: StockTab; costs: boolean }) => (
  <Tabs
    label={W.title}
    here={HREF[here]}
    tabs={(Object.keys(HREF) as StockTab[])
      .filter((tab) => costs || tab !== "orders")
      .map((tab) => ({ href: HREF[tab], label: W.tabs[tab] }))}
  />
);
