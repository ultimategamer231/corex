"use client";

import { Select } from "@corex/ui/components/select";
import { useId, useState } from "react";
import { FormField } from "@/components/action-form";
import { Tick } from "@/components/closing/tick";
import { words } from "@/words";

const W = words.payroll;
type Kind = "allowance" | "deduction";

/** What an allowance or deduction counts for; which questions there are depends on the kind. */
export function PartTicks({
  kind: fixed,
  part,
}: {
  /** It is there already: an allowance does not become a deduction. */
  kind?: Kind;
  part?: { taxable: boolean; in_shares: boolean; before_tax: boolean; handed_over: boolean };
}) {
  const [kind, setKind] = useState<Kind | "">(fixed ?? "");
  const id = useId();
  return (
    <>
      {fixed ? (
        <input type="hidden" name="kind" value={fixed} />
      ) : (
        <FormField name="kind" label={W.kind} required>
          <Select value={kind} onChange={(e) => setKind(e.target.value as Kind | "")}>
            <option value="">{W.errors.kind}</option>
            <option value="allowance">{W.kindsLong.allowance}</option>
            <option value="deduction">{W.kindsLong.deduction}</option>
          </Select>
        </FormField>
      )}
      {kind === "allowance" ? (
        <div>
          <Tick name="taxable" id={`${id}t`} checked={part?.taxable ?? true}>
            {W.partTaxed}
          </Tick>
          <Tick name="in_shares" id={`${id}s`} checked={part?.in_shares ?? true}>
            {W.partShares}
          </Tick>
        </div>
      ) : null}
      {kind === "deduction" ? (
        <div>
          <Tick name="before_tax" id={`${id}b`} checked={part?.before_tax ?? false}>
            {W.partBefore}
          </Tick>
          <Tick name="handed_over" id={`${id}h`} checked={part?.handed_over ?? true}>
            {W.partHanded}
            <span className="block text-sm text-muted">{W.partHandedHint}</span>
          </Tick>
        </div>
      ) : null}
    </>
  );
}
