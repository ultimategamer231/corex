import { Select } from "@corex/ui/components/select";
import { FormField } from "@/components/action-form";
import type { Branches } from "@/lib/branches";

/**
 * Which branch a new record belongs to. Not shown with one branch, or while looking at
 * one: the server then takes that one.
 */
export function BranchField({ branches }: { branches: Branches }) {
  if (!branches.several || branches.current) return null;
  return (
    <FormField name="branch" label="Branch" required>
      <Select defaultValue="">
        <option value="">Choose</option>
        {branches.all.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </Select>
    </FormField>
  );
}
