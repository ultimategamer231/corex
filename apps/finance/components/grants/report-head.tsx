import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Filters } from "@/components/filters";
import { PageHeader } from "@/components/page-head";
import { Tabs } from "@/components/tabs";
import type { Grant } from "@/lib/grants";
import { words } from "@/words";

const W = words.grants;

/** The three parts of what a donor gets, for the same days. */
export function ReportHead({
  grant,
  days,
  here,
}: {
  grant: Pick<Grant, "id" | "name">;
  days: { from: string; to: string };
  here: "" | "/costs" | "/receipts";
}) {
  const base = `/grants/${grant.id}/report`;
  const query = `?from=${days.from}&to=${days.to}`;
  return (
    <div className="print:hidden">
      <PageHeader
        title={W.donorReport}
        description={W.reportAbout}
        back={{ href: `/grants/${grant.id}`, label: grant.name }}
      />
      <Tabs
        label={W.donorReport}
        here={`${base}${here}${query}`}
        tabs={[
          { href: `${base}${query}`, label: W.budget },
          { href: `${base}/costs${query}`, label: W.costList },
          { href: `${base}/receipts${query}`, label: W.receiptPages },
        ]}
      />
      <Filters label={W.donorReport}>
        {(["from", "to"] as const).map((key) => (
          <div key={key}>
            <Label htmlFor={`report-${key}`}>{W[key]}</Label>
            <Input id={`report-${key}`} type="date" name={key} required defaultValue={days[key]} />
          </div>
        ))}
      </Filters>
    </div>
  );
}
