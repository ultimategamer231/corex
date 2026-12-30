import { rows } from "@corex/product/queries";
import { saveMonthEnd } from "@/app/(app)/accounts/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { getShow } from "@/lib/business";
import { rateQuestion } from "@/lib/rates";
import { getSession } from "@/lib/session";
import { words } from "@/words";
import { RateField } from "./rate-field";

const W = words.accounts;

/** Yellow, because it waits: the rates of the last day of a month that is over (FIN-63). */
export async function MonthEndRates({
  month,
  currencies,
  after,
  main,
}: {
  month: string;
  currencies: string[];
  /** How many months wait behind this one. */
  after: number;
  main: string;
}) {
  const [show, { supabase }] = await Promise.all([getShow(), getSession()]);
  const [y = 0, m = 1] = month.split("-").map(Number);
  const day = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const known = await Promise.all(
    currencies.map(async (currency) => {
      const { label, divides } = rateQuestion(main, currency);
      const [last] = rows(
        await supabase
          .from("exchange_rates")
          .select("rate")
          .eq("from_currency", divides ? main : currency)
          .eq("to_currency", divides ? currency : main)
          .lte("date", day)
          .order("date", { ascending: false })
          .limit(1),
      );
      return { currency, label, divides, rate: last ? String(Number(last.rate)) : "" };
    }),
  );
  return (
    <section
      aria-labelledby="month-end"
      className="border-wait-edge rounded-xl border bg-warning-subtle p-4 text-warning sm:p-6"
    >
      <h2 id="month-end" className="font-display text-[19px] font-bold">
        {W.monthEnd(show.month(month))}
      </h2>
      <p className="mt-1 mb-4 max-w-[720px]">
        {W.monthEndAbout(currencies.join(", "), show.day(day))}{" "}
        {after > 0 ? W.monthsAfter(after) : null}
      </p>
      <ActionForm
        key={month}
        action={saveMonthEnd}
        resetOnSuccess={false}
        aria-label={W.monthEnd(show.month(month))}
      >
        <input type="hidden" name="month" value={month} />
        <div className="flex flex-wrap items-end gap-3">
          {known.map((k) => (
            <div key={k.currency} className="w-56">
              <input type="hidden" name={`divides_${k.currency}`} value={String(k.divides)} />
              <RateField
                name={`rate_${k.currency}`}
                label={k.label}
                hint=""
                currency={k.currency}
                divides={k.divides}
                value={k.rate}
                required
              />
            </div>
          ))}
          <SubmitButton>{W.saveRate}</SubmitButton>
        </div>
      </ActionForm>
    </section>
  );
}
