"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { useState } from "react";
import { FormField } from "@/components/action-form";
import type { MenuItem } from "@/lib/orders";

/** One line of the menu; the part comes from the menu itself, or is a new one. */
export function MenuFields({ parts, item }: { parts: string[]; item?: MenuItem }) {
  const [part, setPart] = useState(item?.part ?? parts[0] ?? "");
  return (
    <>
      {item ? <input type="hidden" name="id" value={item.id} /> : null}
      <FormField name="name" label="Name" required>
        <Input maxLength={80} autoComplete="off" defaultValue={item?.name} />
      </FormField>
      <FormField name="price" label="Price" required>
        <Input
          inputMode="decimal"
          autoComplete="off"
          defaultValue={item ? String(item.price_minor / 100) : ""}
        />
      </FormField>
      {parts.length > 0 ? (
        <FormField name="part" label="Part of the menu">
          <Select value={part} onChange={(e) => setPart(e.target.value)}>
            {parts.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
            <option value="">A new part</option>
          </Select>
        </FormField>
      ) : null}
      {part === "" ? (
        <FormField name="new_part" label="Name of the part" required>
          <Input maxLength={40} autoComplete="off" placeholder="For example: Mains" />
        </FormField>
      ) : null}
    </>
  );
}
