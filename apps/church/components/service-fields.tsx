import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { FormField } from "@/components/action-form";
import { BranchField } from "@/components/branch-field";
import { Tick } from "@/components/tick";
import type { Branches } from "@/lib/branches";
import { WEEKDAYS } from "@/lib/door";

const MAIN = "Everybody is expected. Missing it counts for “not seen in six weeks”.";

/** One service, or with `weekday` the service of every week. */
export function ServiceFields({
  id,
  name,
  time,
  main,
  date,
  weekday,
  branches,
}: {
  id: string;
  name?: string;
  time?: string;
  main: boolean;
  /** Fixed once the service exists: people came on that day. */
  date?: { value: string; fixed: boolean };
  weekday?: number;
  branches?: Branches;
}) {
  return (
    <>
      <input type="hidden" name="id" value={id} />
      <FormField name="name" label="Name" required>
        <Input defaultValue={name} maxLength={60} autoComplete="off" />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        {date?.fixed ? <input type="hidden" name="date" value={date.value} /> : null}
        {date && !date.fixed ? (
          <FormField name="date" label="Day" required>
            <Input type="date" defaultValue={date.value} />
          </FormField>
        ) : null}
        {weekday !== undefined ? (
          <FormField name="weekday" label="Every" required>
            <Select defaultValue={String(weekday)}>
              {WEEKDAYS.map((day, i) => (
                <option key={day} value={i}>
                  {day}
                </option>
              ))}
            </Select>
          </FormField>
        ) : null}
        <FormField name="time" label="Begins at" required>
          <Input type="time" defaultValue={time} />
        </FormField>
      </div>
      <Tick name="main" label={MAIN} defaultChecked={main} />
      {branches ? <BranchField branches={branches} /> : null}
    </>
  );
}
