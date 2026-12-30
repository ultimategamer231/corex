import { rows } from "@corex/product/queries";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { Card, CardHead } from "@/components/card";
import type { Session } from "@/lib/session";
import type { Show } from "@/lib/show";
import { words } from "@/words";

const W = words.home.reader;
const PAGES = {
  trial: "/reports/trial",
  journal: "/journal",
  closing: "/closing",
  history: "/history",
} as const;

/** For an outside accountant, in the place of what the office still has to do. */
export async function ReaderStart({ session, show }: { session: Session; show: Show }) {
  const own = await session.supabase
    .from("readers")
    .select("until")
    .eq("user_id", session.member.userId)
    .maybeSingle()
    .then(rows);
  return (
    <Card aria-labelledby="start-title">
      <CardHead id="start-title" title={W.title} line>
        {own ? (
          <p className="w-full text-[15px] text-muted">{W.until(show.day(own.until))}</p>
        ) : null}
      </CardHead>
      <ul className="divide-y divide-border">
        {(Object.keys(PAGES) as (keyof typeof PAGES)[]).map((page) => {
          const [title, about] = W.pages[page];
          return (
            <li key={page}>
              <Link
                href={PAGES[page]}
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
  );
}
