import { Banknote, Landmark, Smartphone } from "lucide-react";
import Link from "next/link";
import type { AccountRow } from "@/lib/finance";
import type { OwnerHome } from "@/lib/home";
import type { Show } from "@/lib/show";
import { words } from "@/words";

const W = words.home;
const ICON = { bank: Landmark, mobile_money: Smartphone, cash: Banknote };

/** How the money went since a few months: a line above its months, read out as one sentence. */
function Trend({
  months,
  currency,
  show,
}: {
  months: OwnerHome["months"];
  currency: string;
  show: Show;
}) {
  const [width, height, top] = [300, 96, 14];
  const values = months.map((m) => m.have);
  const low = Math.min(0, ...values);
  const span = Math.max(1, Math.max(...values) - low);
  const at = (value: number, i: number) => ({
    x: (i / Math.max(1, months.length - 1)) * (width - 8) + 4,
    y: top + (1 - (value - low) / span) * (height - top - 4),
  });
  const points = values.map(at);
  const line = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const first = months[0];
  const last = points.at(-1);
  if (!first || !last) return null;
  return (
    <figure className="w-full max-w-[320px]">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block w-full overflow-visible"
        role="img"
        aria-label={W.haveTrend(
          show.month(first.month),
          show.money(first.have, currency),
          show.money(values.at(-1), currency),
        )}
      >
        <polygon
          points={`4,${height} ${line} ${width - 4},${height}`}
          className="fill-sheet-panel"
        />
        <polyline
          points={line}
          fill="none"
          className="stroke-on-dark"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <circle cx={last.x} cy={last.y} r="4" className="fill-white" />
      </svg>
      <div aria-hidden="true" className="mt-1.5 flex justify-between text-[13px] text-on-dark">
        {months.map((m, i) => (
          <span key={m.month}>{i === months.length - 1 ? W.now : show.shortMonth(m.month)}</span>
        ))}
      </div>
    </figure>
  );
}

/** "Money you have now": the top sheet of a receipt book, with the yellow and pink under it. */
export function ThreeSheets({
  accounts,
  home,
  currency,
  show,
}: {
  accounts: AccountRow[];
  home: OwnerHome;
  currency: string;
  show: Show;
}) {
  const have = home.months.at(-1)?.have ?? 0;
  const late = home.owed.total - (home.owed.parts[0] ?? 0);
  const shown = accounts.filter((a) => a.active);
  // Long amounts get smaller letters, so they stay on the sheet on a small phone.
  const total = show.money(have, currency);
  return (
    <section aria-labelledby="have-title" className="relative pr-2.5 pb-2.5 sm:pr-3.5 sm:pb-3.5">
      <span
        aria-hidden="true"
        className="border-danger-edge absolute top-2.5 right-0 bottom-0 left-2.5 rounded-2xl border bg-danger-subtle sm:top-3.5 sm:left-3.5"
      />
      <span
        aria-hidden="true"
        className="border-wait-edge absolute inset-[5px] rounded-2xl border bg-warning-subtle sm:inset-[7px]"
      />
      <div className="dark-surface relative grid rounded-2xl bg-primary text-primary-foreground lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-5 p-4 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-5">
            <div className="min-w-0">
              <h2 id="have-title" className="font-sans text-[15px] font-normal text-on-dark">
                {W.have}
              </h2>
              <p
                className={`font-display leading-tight font-bold tracking-[-0.02em] ${total.length > 15 ? "text-[28px] sm:text-[42px]" : "text-[38px] sm:text-[54px]"}`}
              >
                {total}
              </p>
            </div>
            {have !== 0 || home.months.some((m) => m.have !== 0) ? (
              <div className="hidden flex-1 justify-end sm:flex">
                <Trend months={home.months} currency={currency} show={show} />
              </div>
            ) : null}
          </div>
          {shown.length === 0 ? (
            <p className="text-on-dark">
              {W.noAccounts}{" "}
              <Link href="/accounts" className="font-semibold text-white underline">
                {W.addAccount}
              </Link>
            </p>
          ) : (
            <ul className="grid gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(210px,1fr))] sm:gap-3">
              {shown.map((a) => {
                const Icon = ICON[a.type];
                return (
                  <li key={a.id} className="bg-sheet-panel rounded-xl px-3.5 py-3">
                    <p className="flex items-center gap-2 text-[15px] text-on-dark">
                      <Icon className="size-[18px] shrink-0" aria-hidden="true" />
                      <span className="min-w-0 truncate">{a.name}</span>
                    </p>
                    <p className="mt-1 text-[17px] font-semibold">
                      {show.money(a.balance_minor, a.currency)}
                    </p>
                    {a.currency !== currency ? (
                      <p className="text-[13px] text-on-dark">
                        {W.inMain(show.money(a.base_minor, currency))}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {/* The stub on the right, behind a perforated line. */}
        <div className="border-sheet-line relative flex flex-col gap-2 border-t-2 border-dashed p-4 sm:p-7 lg:border-t-0 lg:border-l-2">
          {/* The holes of a stub that tears off: the page and the next sheet show through. */}
          <span
            aria-hidden="true"
            className="absolute -top-px -left-3 hidden h-[11px] w-[22px] rounded-b-full bg-surface lg:block"
          />
          <span
            aria-hidden="true"
            className="absolute -bottom-px -left-3 hidden h-[11px] w-[22px] rounded-t-full bg-warning-subtle lg:block"
          />
          <p className="text-[15px] text-on-dark">{W.stillToCome}</p>
          <p className="font-display text-[26px] leading-tight font-bold sm:text-[32px]">
            {show.money(home.owed.total, currency)}
          </p>
          <p className="border-sheet-line mt-auto border-t pt-4 text-[15px] text-on-dark">
            {late > 0 ? W.late(show.money(late, currency)) : W.notLate}
          </p>
        </div>
      </div>
    </section>
  );
}
