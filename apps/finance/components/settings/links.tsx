import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { Card, CardHead } from "@/components/card";
import { words } from "@/words";

const W = words.setup;
type Page = keyof typeof W.pages;
const GROUPS: Record<keyof typeof W.groups, Page[]> = {
  business: ["business", "people", "categories", "currencies"],
  selling: ["documents", "pay", "taxes", "reminders", "paying", "selling"],
  more: ["devices", "days", "package", "history"],
};
/** Only the Owner and an Admin may open these; the others are for the accountant too. */
const MANAGERS_ONLY: Page[] = [
  "people",
  "documents",
  "reminders",
  "selling",
  "devices",
  "package",
  "history",
];
/** These stand in the menu too, with an address of their own. */
const ELSEWHERE: Partial<Record<Page, string>> = { days: "/day-totals", history: "/history" };

/** Every settings page, by what it is about. */
export function SettingsLinks({ manager, paying }: { manager: boolean; paying: boolean }) {
  return (
    <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-2">
      {(Object.keys(GROUPS) as (keyof typeof GROUPS)[]).map((group) => (
        <Card key={group} aria-labelledby={`settings-${group}`}>
          <CardHead id={`settings-${group}`} title={W.groups[group]} line />
          <ul className="divide-y divide-border">
            {GROUPS[group]
              .filter(
                (page) =>
                  (manager || !MANAGERS_ONLY.includes(page)) && (paying || page !== "paying"),
              )
              .map((page) => {
                const [title, about] = W.pages[page];
                return (
                  <li key={page}>
                    <Link
                      href={ELSEWHERE[page] ?? `/settings/${page}`}
                      className="flex min-h-[62px] items-center justify-between gap-4 px-4 py-2.5 transition-colors duration-100 hover:bg-surface sm:px-6"
                    >
                      <span>
                        <span className="block font-semibold text-primary">{title}</span>
                        <span className="block text-[15px] text-muted">{about}</span>
                      </span>
                      <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
          </ul>
        </Card>
      ))}
    </div>
  );
}
