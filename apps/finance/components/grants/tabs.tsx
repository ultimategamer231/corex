import { Tabs } from "@/components/tabs";
import { words } from "@/words";

const T = words.grants.tabs;
const LIST = [
  { href: "/grants", label: T.open },
  { href: "/grants?state=done", label: T.done },
  { href: "/grants/money", label: T.money },
];

export const GrantTabs = ({ here }: { here: string }) => (
  <Tabs label={words.grants.title} here={here} tabs={LIST} />
);
