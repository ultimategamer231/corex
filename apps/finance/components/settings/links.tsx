import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { CARD } from "@/components/card";
import { words } from "@/words";

const W = words.setup;
/** Only the Owner and an Admin may open these; the others are for the accountant too. */
const MANAGERS_ONLY = ["documents", "reminders", "selling"];

/** The settings pages of selling. */
export function SettingsLinks({ manager }: { manager: boolean }) {
  return (
    <section aria-labelledby="selling-settings">
      <h2 id="selling-settings" className="font-display text-[19px] font-bold">
        {W.title}
      </h2>
      <p className="mt-1 mb-4 text-muted">{W.about}</p>
      <ul className={`${CARD} max-w-3xl divide-y divide-border overflow-hidden`}>
        {Object.entries(W.pages)
          .filter(([name]) => manager || !MANAGERS_ONLY.includes(name))
          .map(([name, [title, about]]) => (
            <li key={name}>
              <Link
                href={`/settings/${name}`}
                className="flex min-h-16 items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-surface sm:px-5"
              >
                <span>
                  <span className="block font-semibold text-primary">{title}</span>
                  <span className="block text-sm text-muted">{about}</span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
              </Link>
            </li>
          ))}
      </ul>
    </section>
  );
}
