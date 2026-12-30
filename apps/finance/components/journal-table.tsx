import { cn } from "@corex/ui/lib/utils";
import Link from "next/link";
import type { JournalEntry, JournalLine } from "@/lib/journal-entry";
import type { Show } from "@/lib/show";
import { words } from "@/words";
import { Table, Td, Th } from "./table";

const W = words.books;

/** The accounts on one side: their names, or how many when there are more than two. */
function side(lines: JournalLine[], which: "debit" | "credit") {
  const names = [...new Set(lines.filter((l) => l[which] > 0).map((l) => l.account))];
  return names.length > 2 ? W.several(names.length) : names.join(", ");
}

export const numberLink =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2";

export function JournalTable({
  entries,
  currency,
  show,
  year = false,
}: {
  entries: JournalEntry[];
  currency: string;
  show: Show;
  year?: boolean;
}) {
  return (
    <div className="@container">
      <Table>
        <thead>
          <tr>
            <Th>{W.date}</Th>
            <Th>{W.number}</Th>
            <Th>{W.what}</Th>
            <Th className="@max-xl:hidden">{W.debit}</Th>
            <Th className="@max-xl:hidden">{W.credit}</Th>
            <Th numeric>{W.amount(currency)}</Th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.id}>
              <Td className="whitespace-nowrap">
                {year ? (
                  <>
                    <span className="@max-xl:hidden">{show.day(e.date)}</span>
                    <span className="@xl:hidden">{show.shortDay(e.date)}</span>
                  </>
                ) : (
                  show.shortDay(e.date)
                )}
              </Td>
              <Td className="py-0">
                <Link
                  href={`/journal/${e.number}`}
                  aria-label={W.entry(String(e.number))}
                  className={numberLink}
                >
                  {e.number}
                </Link>
              </Td>
              <Td className={cn("sm:min-w-44", e.corrects && "text-danger")}>
                {e.corrects ? W.corrects(String(e.corrects.number)) : e.what}
                <span className="block text-sm text-muted @xl:hidden">
                  {W.both(side(e.lines, "debit"), side(e.lines, "credit"))}
                </span>
              </Td>
              <Td className="min-w-32 @max-xl:hidden">{side(e.lines, "debit")}</Td>
              <Td className="min-w-32 @max-xl:hidden">{side(e.lines, "credit")}</Td>
              <Td numeric>{show.amount(e.amount, currency)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
