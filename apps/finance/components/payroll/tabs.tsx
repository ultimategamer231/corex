import { Tabs } from "@/components/tabs";
import { words } from "@/words";

const W = words.payroll;

export function PayrollTabs({ here }: { here: string }) {
  return (
    <Tabs
      label={W.title}
      here={here}
      tabs={[
        { href: "/payroll", label: W.tabs.runs },
        { href: "/payroll/employees", label: W.tabs.employees },
        { href: "/payroll/components", label: W.tabs.parts },
      ]}
    />
  );
}
