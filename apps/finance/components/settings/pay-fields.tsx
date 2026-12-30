import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { FormField } from "@/components/action-form";
import { words } from "@/words";

const W = words.setup.pay;
export type PayValues = { id: string; kind: string; company: string; holder: string };

/** The fields of a way to pay. New details for an old one keep its kind, bank and name. */
export function PayFields({ id, replaces }: { id: string; replaces?: PayValues }) {
  return (
    <>
      <input type="hidden" name="id" value={id} />
      {replaces ? <input type="hidden" name="replaces" value={replaces.id} /> : null}
      <FormField name="kind" label={W.kind} required>
        <Select defaultValue={replaces?.kind ?? ""}>
          <option value="">{words.money.choose}</option>
          {Object.entries(W.kinds).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField name="company" label={W.company} required>
        <Input maxLength={80} autoComplete="off" defaultValue={replaces?.company} />
      </FormField>
      <FormField name="holder" label={W.holder} required>
        <Input maxLength={120} autoComplete="off" defaultValue={replaces?.holder} />
      </FormField>
      <FormField name="number" label={W.number} required>
        <Input maxLength={60} autoComplete="off" />
      </FormField>
      <FormField name="note" label={W.note} hint={W.noteHint}>
        <Input maxLength={200} autoComplete="off" />
      </FormField>
    </>
  );
}
