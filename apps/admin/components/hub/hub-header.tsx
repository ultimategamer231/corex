import { PageHeader } from "@corex/ui/components/page-header";
import type * as React from "react";
import { SubNav } from "@/components/sub-nav";

/** The title of both lists, with the way between them. */
export function HubHeader({
  description,
  action,
}: {
  description: string;
  action: React.ReactNode;
}) {
  return (
    <div>
      <PageHeader title="Business Hub" description={description} actions={action} />
      <div className="mt-4 -mb-6">
        <SubNav
          label="Business Hub"
          items={[
            { href: "/hub", label: "Tools" },
            { href: "/hub/orders", label: "Orders" },
          ]}
        />
      </div>
    </div>
  );
}

export function HubStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-xl border border-border bg-background p-4">
      <dt className="text-sm font-semibold text-muted">{label}</dt>
      <dd className="mt-auto font-display text-xl font-bold break-words text-ink sm:text-2xl">
        {value}
      </dd>
    </div>
  );
}
