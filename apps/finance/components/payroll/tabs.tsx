import { Tabs } from "@/components/tabs";
import type { PayrollAccess } from "@/lib/payroll-access";
import { words } from "@/words";

const W = words.payroll;

export function PayrollTabs({
  here,
  access,
}: {
  here: string;
  access: Pick<PayrollAccess, "pay">;
}) {
  return (
    <Tabs
      label={W.title}
      here={here}
      tabs={[
        { href: "/payroll", label: W.tabs.runs },
        { href: "/payroll/due", label: W.tabs.due },
        ...(access.pay
          ? [
              { href: "/payroll/employees", label: W.tabs.employees },
              { href: "/payroll/advances", label: W.tabs.advances },
            ]
          : []),
        { href: "/payroll/components", label: W.tabs.parts },
      ]}
    />
  );
}
