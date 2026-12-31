import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import type * as React from "react";
import { PERIODS } from "@/lib/report/period";
import { CHOICES, type ReportRequest } from "@/lib/report-request";
import { words } from "@/words";
import { Filters } from "./filters";

const W = words.reports;

function Choice({
  name,
  label,
  value,
  width = "w-48",
  children,
}: {
  name: string;
  label: string;
  value: string;
  width?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`flex ${width} max-w-full flex-col gap-1.5`}>
      <Label htmlFor={name}>{label}</Label>
      <Select id={name} name={name} defaultValue={value}>
        {children}
      </Select>
    </div>
  );
}

function Day({ name, label, value }: { name: string; label: string; value: string }) {
  return (
    <div className="flex w-44 flex-col gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} type="date" defaultValue={value} required />
    </div>
  );
}

/** What a report can show: only the choices this one has. */
export function ReportChoices({
  request,
  accounts,
  yearEnd,
  places = [],
}: {
  request: ReportRequest;
  /** Whether there are any year-end entries to leave out. */
  yearEnd: boolean;
  accounts: { id: string; name: string }[];
  /** The projects or branches to choose from. */
  places?: { id: string; name: string }[];
}) {
  const { of, basis, compare, by, account, place } = CHOICES[request.kind];
  const day = of === "day";
  const compares = day ? W.compareDays : W.compares;
  return (
    <Filters label={W.choices} key={request.kind} className="print:hidden">
      {account ? (
        <Choice name="account" label={W.account} value={request.account ?? ""} width="w-64">
          <option value="">{account === "any" ? W.allAccounts : W.chooseAccount}</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Choice>
      ) : null}
      {place ? (
        <Choice
          name="place"
          label={request.kind === "projects" ? words.labels.project : words.labels.branch}
          value={request.place ?? ""}
          width="w-64"
        >
          <option value="">
            {W.allPlaces[request.kind === "projects" ? "projects" : "branches"]}
          </option>
          {places.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Choice>
      ) : null}
      {day ? (
        <Day name="day" label={W.day} value={request.period.to} />
      ) : (
        <Choice name="period" label={W.period} value={request.periodName} width="w-44">
          {PERIODS.map((p) => (
            <option key={p} value={p}>
              {W.periods[p]}
            </option>
          ))}
        </Choice>
      )}
      {!day && request.periodName === "own" ? (
        <>
          <Day name="from" label={W.from} value={request.period.from} />
          <Day name="to" label={W.to} value={request.period.to} />
        </>
      ) : null}
      {basis ? (
        <Choice name="basis" label={W.basis} value={request.basis} width="w-44">
          <option value="billed">{W.bases.billed}</option>
          <option value="paid">{W.bases.paid}</option>
        </Choice>
      ) : null}
      {compare && (!place || request.place) ? (
        <Choice name="compare" label={W.compare} value={request.compare ?? ""} width="w-56">
          <option value="">{compares.none}</option>
          <option value="before">{compares.before}</option>
          <option value="year">{compares.year}</option>
        </Choice>
      ) : null}
      {yearEnd ? (
        <Choice
          name="yearend"
          label={words.closing.without}
          value={request.withoutYearEnd ? "without" : ""}
          width="w-44"
        >
          <option value="">{words.closing.withThem}</option>
          <option value="without">{words.closing.withoutThem}</option>
        </Choice>
      ) : null}
      {by ? (
        <Choice name="by" label={W.by} value={request.by} width="w-56">
          <option value="contact">{W.bys.contact}</option>
          <option value="document">{request.kind === "owed" ? W.bys.document : W.byBills}</option>
        </Choice>
      ) : null}
    </Filters>
  );
}
