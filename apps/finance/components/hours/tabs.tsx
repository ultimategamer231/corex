import { Tabs } from "@/components/tabs";
import { words } from "@/words";

const W = words.hours;
export type HoursTab = "all" | "waiting" | "people";
export const tabHref = (tab: HoursTab) => (tab === "all" ? "/hours" : `/hours?show=${tab}`);

export const HoursTabs = ({ here }: { here: HoursTab }) => (
  <Tabs
    label={W.title}
    here={tabHref(here)}
    tabs={(["all", "waiting", "people"] as const).map((tab) => ({
      href: tabHref(tab),
      label: W.tabs[tab],
    }))}
  />
);
