import { cn } from "@corex/ui/lib/utils";
import Link from "next/link";

/** Lists that belong together, side by side. */
export function Tabs({
  label,
  tabs,
  here,
}: {
  label: string;
  tabs: { href: string; label: string }[];
  here: string;
}) {
  return (
    <nav aria-label={label} className="mb-5 overflow-x-auto border-b border-border-strong">
      <ul className="flex gap-1">
        {tabs.map((tab) => (
          <li key={tab.href}>
            <Link
              href={tab.href}
              aria-current={tab.href === here ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center border-b-[3px] px-3 font-semibold whitespace-nowrap transition-colors",
                tab.href === here
                  ? "border-primary text-primary"
                  : "border-transparent text-muted hover:text-ink",
              )}
            >
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
