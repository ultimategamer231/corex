import { cn } from "@corex/ui/lib/utils";
import Link from "next/link";
import { words } from "@/words";

const W = words.selling;
const TABS = {
  invoices: "/invoices",
  quotes: "/invoices/quotes",
  creditNotes: "/invoices/credit-notes",
  items: "/invoices/items",
} as const;

/** The lists of selling, side by side. */
export function SellingTabs({ here }: { here: keyof typeof TABS }) {
  return (
    <nav aria-label={W.tabs} className="mb-5 overflow-x-auto border-b border-border-strong">
      <ul className="flex gap-1">
        {Object.entries(TABS).map(([name, href]) => (
          <li key={name}>
            <Link
              href={href}
              aria-current={name === here ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center border-b-[3px] px-3 font-semibold whitespace-nowrap transition-colors",
                name === here
                  ? "border-primary text-primary"
                  : "border-transparent text-muted hover:text-ink",
              )}
            >
              {W.tab[name as keyof typeof TABS]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
