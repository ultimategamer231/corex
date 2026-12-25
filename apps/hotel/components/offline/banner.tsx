import { CloudOff } from "lucide-react";
import type * as React from "react";

/** Says that the internet is away, and what to do now. */
export function CutBanner({
  title,
  icon = <CloudOff />,
  action,
  children,
}: {
  title: string;
  icon?: React.ReactElement;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div
      role="status"
      className="mb-6 flex flex-col gap-4 rounded-xl border border-notice-border bg-notice-subtle p-5 text-notice md:flex-row md:items-center print:hidden"
    >
      <span
        aria-hidden="true"
        className="shrink-0 self-start text-notice-icon max-md:hidden [&_svg]:size-6"
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-display text-lg font-bold">{title}</p>
        <p className="text-[15px]">{children}</p>
      </div>
      {action}
    </div>
  );
}
