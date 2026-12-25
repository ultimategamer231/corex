"use client";

import type { Currency } from "@corex/core/money";
import { money } from "@corex/product/format";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Lock } from "lucide-react";
import { useState } from "react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Note } from "@/components/bits";
import type { FormAction } from "@/components/state-button";
import { Cell, Head, HotelTable, Total } from "@/components/table";
import { NOTES, readNotes, worth } from "@/lib/cash";
import { CURRENCY_NAMES } from "@/lib/money";

/** The person at the box counts before the system says what it expects (HOT-09). */
export function CountForm({
  action,
  days,
}: {
  action: FormAction;
  days: { day: string; label: string }[];
}) {
  const [id] = useState(() => crypto.randomUUID());
  const [typed, setTyped] = useState<Record<string, string>>({});
  const notes = readNotes(typed);
  return (
    <ActionForm action={action} aria-label="Count the cash" resetOnSuccess={false}>
      <input type="hidden" name="id" value={id} />
      {days.length > 1 ? (
        <FormField name="day" label="Which day do you close?" className="max-w-sm">
          <Select defaultValue={days[0]?.day}>
            {days.map((d) => (
              <option key={d.day} value={d.day}>
                {d.label}
              </option>
            ))}
          </Select>
        </FormField>
      ) : (
        <input type="hidden" name="day" value={days[0]?.day} />
      )}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {(["USD", "LRD"] as const satisfies Currency[]).map((c) => (
          <Panel key={c} id={c.toLowerCase()} title={CURRENCY_NAMES[c]}>
            <HotelTable label={`Notes in ${CURRENCY_NAMES[c]}`} bare>
              <Head columns={["Note", "How many", { label: "Together", right: true }]} />
              <tbody>
                {[...NOTES[c].map(String), "coins"].map((note) => {
                  const name = `${c}-${note}`;
                  const n = Number(typed[name] ?? 0);
                  const label =
                    note === "coins"
                      ? "Coins, in cents"
                      : money(Number(note) * 100, c).replace(".00", "");
                  return (
                    <tr key={note}>
                      <Cell className="font-semibold">{label}</Cell>
                      <Cell className="py-1.5">
                        <Input
                          name={name}
                          aria-label={`${label}, how many`}
                          inputMode="numeric"
                          autoComplete="off"
                          value={typed[name] ?? ""}
                          onChange={(e) => setTyped((t) => ({ ...t, [name]: e.target.value }))}
                          className="w-24 text-center font-bold"
                        />
                      </Cell>
                      <Cell right>
                        {Number.isInteger(n) && n >= 0 ? money(worth({ [note]: n }), c) : "-"}
                      </Cell>
                    </tr>
                  );
                })}
              </tbody>
              <Total span={2} cells={["Together", notes ? money(worth(notes[c]), c) : "-"]} />
            </HotelTable>
          </Panel>
        ))}
      </div>
      <Note icon={<Lock />}>
        Count first. The system shows what it expected after you send the count, and every count is
        kept.
      </Note>
      <SubmitButton variant="accent" className="self-start" disabled={!notes}>
        I have counted
      </SubmitButton>
    </ActionForm>
  );
}
