import { Initials } from "@corex/ui/components/initials";
import { cn } from "@corex/ui/lib/utils";
import Link from "next/link";
import type { Child } from "@/lib/highschool";

/** The parent's children side by side; nothing when there is only one. */
export function ChildSwitcher({
  items,
  current,
  path,
}: {
  items: Child[];
  current: string;
  /** The page to stay on. */
  path: string;
}) {
  if (items.length < 2) return null;
  return (
    <nav aria-label="Children" className="mb-5 print:hidden">
      <ul className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
        {items.map((c) => (
          <li key={c.id}>
            <Link
              href={`${path}?student=${c.id}`}
              scroll={false}
              aria-current={c.id === current ? "page" : undefined}
              className={cn(
                "flex min-h-16 items-center gap-3 rounded-xl border-2 bg-background px-3 py-2.5 transition-colors duration-150 sm:min-w-60 sm:px-4",
                c.id === current
                  ? "border-primary bg-tint"
                  : "border-border hover:border-border-strong",
              )}
            >
              <Initials name={`${c.first_name} ${c.last_name}`} />
              <span className="flex min-w-0 flex-col">
                <span className="font-display font-bold text-ink">
                  {c.first_name}
                  <span className="max-sm:sr-only"> {c.last_name}</span>
                </span>
                <span className="text-sm text-ink-soft">{c.class ?? "No class yet"}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
