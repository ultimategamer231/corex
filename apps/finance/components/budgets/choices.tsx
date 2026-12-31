import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import { Filters } from "@/components/filters";
import type { BudgetView } from "@/lib/budgets";
import { words } from "@/words";

const W = words.budgets;
/** A business year by its first day. */
export type YearChoice = { start: string; name: string };

function Choice({
  name,
  label,
  value,
  list,
}: {
  name: string;
  label: string;
  value: string;
  list: [string, string][];
}) {
  return (
    <div className="flex w-52 max-w-full flex-col gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Select id={name} name={name} defaultValue={value}>
        {list.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </Select>
    </div>
  );
}

export function BudgetChoices({
  view,
  years,
  running,
}: {
  view: BudgetView;
  years: YearChoice[];
  /** Only a year that is running can be shown up to this month. */
  running: boolean;
}) {
  return (
    <Filters label={W.title}>
      <Choice
        name="year"
        label={W.year}
        value={view.year.slice(0, 7)}
        list={years.map((y) => [y.start.slice(0, 7), y.name])}
      />
      {running ? (
        <Choice
          name="show"
          label={W.period}
          value={view.show}
          list={[
            ["sofar", W.periods.sofar],
            ["year", W.periods.year],
          ]}
        />
      ) : null}
      <Choice
        name="basis"
        label={W.basis}
        value={view.basis}
        list={Object.entries(words.reports.bases)}
      />
    </Filters>
  );
}
