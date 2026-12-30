import Link from "next/link";
import { settleConflict } from "@/app/(app)/attention/actions";
import { Card, CardHead } from "@/components/card";
import { Pages } from "@/components/pages";
import { OnePress } from "@/components/selling/side";
import type { loadConflicts } from "@/lib/attention-data";
import { words } from "@/words";

const W = words.attention;

/** The same field, changed by two people: both values with their names (FIN-41). */
export function Conflicts({
  found,
  hrefFor,
}: {
  found: Awaited<ReturnType<typeof loadConflicts>>;
  hrefFor: (page: number) => string;
}) {
  if (found.total === 0) return null;
  return (
    <Card aria-labelledby="conflicts">
      <CardHead id="conflicts" title={W.conflicts} line>
        <p className="w-full text-[15px] text-muted">{W.conflictsAbout}</p>
      </CardHead>
      <ul className="divide-y divide-border">
        {found.list.map((c) => (
          <li key={c.id} aria-label={c.title} className="px-4 py-4 sm:px-6">
            <p className="flex flex-wrap items-baseline justify-between gap-x-4">
              <Link
                href={c.href}
                className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-[3px]"
              >
                {c.title}
              </Link>
              <span className="text-[15px] text-muted">{c.at}</span>
            </p>
            <div className="mt-1 grid gap-3 sm:grid-cols-2">
              <Choice
                title={W.now}
                value={c.kept}
                about={c.keptBy ? W.changedBy(c.keptBy) : ""}
                id={c.id}
                use="no"
              />
              <Choice title={W.offered(c.offeredBy)} value={c.offered} id={c.id} use="yes" />
            </div>
          </li>
        ))}
      </ul>
      <Pages label={W.conflicts} page={found.page} total={found.total} hrefFor={hrefFor} />
    </Card>
  );
}

function Choice({
  title,
  value,
  about,
  id,
  use,
}: {
  title: string;
  value: string;
  about?: string;
  id: string;
  use: "yes" | "no";
}) {
  return (
    <div className="flex flex-col justify-between gap-3 rounded-lg border border-border p-3.5">
      <div className="min-w-0">
        <p className="text-sm text-muted">{title}</p>
        <p className="font-semibold break-words whitespace-pre-line">{value}</p>
        {about ? <p className="text-sm text-muted">{about}</p> : null}
      </div>
      <OnePress action={settleConflict} fields={{ id, use }} variant="secondary">
        {use === "yes" ? W.use : W.keep}
      </OnePress>
    </div>
  );
}
