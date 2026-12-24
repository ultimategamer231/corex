import { CURRENCY_NAME } from "@/lib/giving";
import { amountsOf, COLUMNS, type Statement } from "@/lib/statements";
import { cn } from "@corex/ui/lib/utils";

/** A giving statement on the screen, as the PDF prints it. */
export function StatementPaper({
  church,
  address,
  period,
  statement,
  notes,
  treasurer,
  made,
}: {
  church: string;
  address: string | null;
  period: string;
  statement: Statement;
  notes: string[];
  /** Null when somebody else than the treasurer looks: the line stays empty. */
  treasurer: string | null;
  made: string;
}) {
  const amounts = (list: string[]) =>
    list.map((amount, i) => (
      <td
        key={i}
        className={cn(
          "py-3 pl-3 text-right whitespace-nowrap tabular-nums",
          amount === "none" && "text-muted",
        )}
      >
        {amount}
      </td>
    ));
  return (
    <article
      aria-labelledby="statement-title"
      className="border border-border bg-background p-5 shadow-preview sm:p-10"
    >
      <header className="flex flex-wrap justify-between gap-x-8 gap-y-4">
        <div>
          <p className="font-display text-xl font-bold text-primary">{church}</p>
          {address ? <p className="text-sm text-ink-soft">{address}</p> : null}
        </div>
        <div className="sm:text-right">
          <h2 id="statement-title" className="font-display text-2xl font-extrabold">
            Giving statement
          </h2>
          <p className="text-ink-soft">{period}</p>
        </div>
      </header>
      <p className="mt-6 font-semibold">{statement.name}</p>
      <p className="text-sm text-ink-soft">Member {statement.number}</p>
      <table className="mt-6 w-full text-[15px]">
        <thead>
          <tr className="border-b-2 border-ink text-sm">
            <th scope="col" className="py-2 text-left font-semibold">
              Type
            </th>
            {COLUMNS.map((c) => (
              <th key={c} scope="col" className="py-2 pl-3 text-right font-semibold">
                {CURRENCY_NAME[c]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {statement.rows.map((r) => (
            <tr key={r.type} className="border-b border-border-subtle">
              <th scope="row" className="py-3 text-left font-normal">
                {r.type}
              </th>
              {amounts(amountsOf(r.sums))}
            </tr>
          ))}
          <tr className="border-t-2 border-ink text-lg font-bold">
            <th scope="row" className="py-3 text-left">
              Total given
            </th>
            {amounts(amountsOf(statement.total))}
          </tr>
        </tbody>
      </table>
      <div className="mt-5 flex flex-col gap-1 text-[15px] text-ink-soft">
        {notes.map((n) => (
          <p key={n}>{n}</p>
        ))}
      </div>
      <footer className="mt-14 flex flex-wrap items-end justify-between gap-4">
        <div className="w-72 max-w-full border-t border-ink pt-2 text-center">
          {treasurer ? <p className="font-semibold">{treasurer}</p> : null}
          <p className="text-sm text-muted">Treasurer</p>
        </div>
        <p className="text-sm text-muted">{made}</p>
      </footer>
    </article>
  );
}
