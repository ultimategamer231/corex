"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { useState } from "react";
import { FormField } from "@/components/action-form";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { words } from "@/words";

const P = words.setup.people;

/** The role of a new person, and for an outside accountant the last day. */
export function RoleField({
  roles,
  today,
  usual,
}: {
  roles: readonly Role[];
  today: string;
  /** The last day when nobody chooses another. */
  usual: string;
}) {
  const [role, setRole] = useState("");
  return (
    <>
      <FormField name="role" label={P.role} required>
        <Select value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">{P.errors.role}</option>
          {roles.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </Select>
      </FormField>
      {role === "auditor" ? (
        <FormField name="until" label={P.until} hint={P.untilHint} required>
          <Input type="date" min={today} defaultValue={usual} />
        </FormField>
      ) : null}
    </>
  );
}
