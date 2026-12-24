"use client";

import { LAB_TEMPLATES, type LabTemplate } from "@corex/core/lab-tests";
import { Button } from "@corex/ui/components/button";
import { Field } from "@corex/ui/components/field";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { saveFields } from "@/app/(app)/lab/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { type DraftField, draftOf } from "@/lib/lab";

const KINDS = { number: "A number", choice: "One of a few answers", text: "Words" } as const;
const GROUPS = [
  ["", "Normal for adults, or for men"],
  ["female_", "Normal for women, when different"],
  ["child_", "Normal for children under 13"],
] as const;

type Row = DraftField & { key: number };
let next = 0;
const row = (f: DraftField): Row => ({ ...f, key: (next += 1) });
const empty = () => row(draftOf({ name: "", kind: "number" }));

/** What one test measures: each row becomes a box for the lab when it sends a result. */
export function LabFieldsForm({ serviceId, fields }: { serviceId: string; fields: DraftField[] }) {
  const [list, setList] = useState<Row[]>(() => fields.map(row));
  const change = (key: number, to: Partial<DraftField>) =>
    setList((all) => all.map((r) => (r.key === key ? { ...r, ...to } : r)));
  return (
    <ActionForm action={saveFields} resetOnSuccess={false} aria-label="What this test measures">
      <input type="hidden" name="service_id" value={serviceId} />
      <input
        type="hidden"
        name="fields"
        value={JSON.stringify(list.map(({ key: _key, ...f }) => f))}
      />
      <Field
        name="template"
        label="Start from a common test"
        hint="This replaces the rows below. Compare the normal values with your own machine and kits."
      >
        <Select
          value=""
          onChange={(e) => {
            const template = LAB_TEMPLATES[e.target.value as LabTemplate];
            if (template) setList(template.fields.map((f) => row(draftOf(f))));
          }}
        >
          <option value="">Choose a test</option>
          {Object.entries(LAB_TEMPLATES).map(([id, t]) => (
            <option key={id} value={id}>
              {t.label}
            </option>
          ))}
        </Select>
      </Field>
      {list.length === 0 ? (
        <p className="text-muted">No rows: the lab writes the result in its own words.</p>
      ) : null}
      {list.map((r, i) => (
        <fieldset key={r.key} className="flex flex-col gap-4 rounded-xl border border-border p-4">
          <legend className="sr-only">Row {i + 1}</legend>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.5fr)_auto]">
            <Field name={`name_${r.key}`} label="What is measured" required>
              <Input
                value={r.name}
                autoComplete="off"
                onChange={(e) => change(r.key, { name: e.target.value })}
              />
            </Field>
            <Field name={`unit_${r.key}`} label="Unit">
              <Input
                value={r.unit}
                autoComplete="off"
                disabled={r.kind !== "number"}
                onChange={(e) => change(r.key, { unit: e.target.value })}
              />
            </Field>
            <Field name={`kind_${r.key}`} label="The answer is">
              <Select
                value={r.kind}
                onChange={(e) => change(r.key, { kind: e.target.value as DraftField["kind"] })}
              >
                {Object.entries(KINDS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Button
              variant="ghost"
              className="self-end justify-self-start"
              onClick={() => setList((all) => all.filter((x) => x.key !== r.key))}
            >
              <X aria-hidden="true" />
              Remove<span className="sr-only"> row {i + 1}</span>
            </Button>
          </div>
          {r.kind === "number" ? (
            <div className="grid gap-4 sm:grid-cols-3">
              {GROUPS.map(([prefix, label]) => (
                <fieldset key={prefix} className="min-w-0">
                  <legend className="mb-1.5 text-sm font-semibold">{label}</legend>
                  <div className="grid grid-cols-2 gap-2">
                    {(["low", "high"] as const).map((end) => (
                      <Input
                        key={end}
                        aria-label={`${label}: ${end === "low" ? "from" : "to"}, row ${i + 1}`}
                        placeholder={end === "low" ? "From" : "To"}
                        inputMode="decimal"
                        autoComplete="off"
                        value={r[`${prefix}${end}`]}
                        onChange={(e) => change(r.key, { [`${prefix}${end}`]: e.target.value })}
                      />
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
          ) : r.kind === "choice" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name={`choices_${r.key}`} label="Answers, one on each line" required>
                <Textarea
                  rows={4}
                  value={r.choices}
                  onChange={(e) => change(r.key, { choices: e.target.value })}
                />
              </Field>
              <Field
                name={`normal_${r.key}`}
                label="The normal answer"
                hint="Any other answer is marked for the doctor."
              >
                <Select
                  value={r.normal_choice}
                  onChange={(e) => change(r.key, { normal_choice: e.target.value })}
                >
                  <option value="">None of them</option>
                  {[...new Set(r.choices.split("\n").map((c) => c.trim()))]
                    .filter(Boolean)
                    .map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                </Select>
              </Field>
            </div>
          ) : null}
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={() => setList((all) => [...all, empty()])}>
          <Plus aria-hidden="true" />
          Add a row
        </Button>
        <SubmitButton>Save</SubmitButton>
      </div>
    </ActionForm>
  );
}
