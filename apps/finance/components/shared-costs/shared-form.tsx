"use client";

import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { Plus, X } from "lucide-react";
import { useMemo, useState } from "react";
import { saveShared } from "@/app/(app)/projects/shared/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { FieldError } from "@/components/money/fields";
import { type Choice, options } from "@/components/money/options";
import { decimalOf } from "@/lib/amounts";
import { showFor } from "@/lib/show";
import { words } from "@/words";

const W = words.shared;
const OWN = "own";
type Part = { key: number; project: string; share: string };

/** One cost and who pays which part of it (FIN-61). */
export function SharedForm({
  id,
  name,
  note,
  from,
  parts: first,
  projects,
  country,
  editing = false,
}: {
  id: string;
  name: string;
  note: string;
  /** The first day of the key. */
  from: string;
  /** Nothing in `project`: the own money. */
  parts: { project: string | null; share: string }[];
  projects: Choice[];
  country: string;
  editing?: boolean;
}) {
  const show = useMemo(() => showFor(country), [country]);
  const [parts, setParts] = useState<Part[]>(() =>
    first.map((p, key) => ({ key, project: p.project ?? OWN, share: p.share })),
  );
  const change = (key: number, some: Partial<Part>) =>
    setParts((all) => all.map((p) => (p.key === key ? { ...p, ...some } : p)));
  const share = (p: Part) => Number(decimalOf(p.share, country, 4) ?? 0);
  const sum = parts.reduce((s, p) => s + share(p), 0);
  const list = [{ id: OWN, name: W.own }, ...projects];
  return (
    <ActionForm
      action={saveShared}
      resetOnSuccess={false}
      aria-label={editing ? W.edit : W.add}
      className="max-w-3xl"
    >
      <input type="hidden" name="id" value={id} />
      <input
        type="hidden"
        name="parts"
        value={JSON.stringify(
          parts
            .filter((p) => p.project)
            .map((p) => ({ project: p.project === OWN ? null : p.project, share: p.share })),
        )}
      />
      <div className={cn(CARD, "grid gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6")}>
        <FormField name="name" label={W.name} hint={W.nameHint} required>
          <Input maxLength={120} autoComplete="off" defaultValue={name} />
        </FormField>
        <FormField name="from" label={W.from} hint={W.fromHint} required>
          <Input type="date" defaultValue={from} />
        </FormField>
        <fieldset className="min-w-0 sm:col-span-2">
          <legend className="font-medium">{W.how}</legend>
          <p className="mb-3 text-sm text-muted">{W.shareHint}</p>
          <ol className="flex flex-col gap-2.5">
            {parts.map((p, i) => (
              <li
                key={p.key}
                className="grid grid-cols-[minmax(0,1fr)_5.5rem_44px] items-center gap-2.5 sm:grid-cols-[minmax(0,1fr)_7rem_4.5rem_44px]"
              >
                <Select
                  aria-label={W.partOf(i + 1)}
                  value={p.project}
                  onChange={(e) => change(p.key, { project: e.target.value })}
                >
                  <option value="">{W.who}</option>
                  {options(
                    list.filter(
                      (c) => c.id === p.project || !parts.some((o) => o.project === c.id),
                    ),
                  )}
                </Select>
                <Input
                  aria-label={W.shareOf(i + 1)}
                  inputMode="decimal"
                  maxLength={12}
                  autoComplete="off"
                  value={p.share}
                  onChange={(e) => change(p.key, { share: e.target.value })}
                  className="text-right tabular-nums"
                />
                <span className="text-right text-muted tabular-nums max-sm:hidden">
                  {sum > 0 && share(p) > 0
                    ? `${show.figure(Math.round((share(p) / sum) * 10_000) / 100)}%`
                    : ""}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={parts.length <= 2}
                  onClick={() => setParts((all) => all.filter((o) => o.key !== p.key))}
                >
                  <X aria-hidden="true" className="size-4" />
                  <span className="sr-only">{W.remove(i + 1)}</span>
                </Button>
              </li>
            ))}
          </ol>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="mt-3"
            onClick={() =>
              setParts((all) => [
                ...all,
                { key: Math.max(...all.map((p) => p.key)) + 1, project: "", share: "" },
              ])
            }
          >
            <Plus aria-hidden="true" className="size-4" />
            {W.addPart}
          </Button>
          <FieldError name="parts" />
        </fieldset>
        <FormField name="note" label={words.projects.note} className="sm:col-span-2">
          <Textarea rows={2} maxLength={1000} defaultValue={note} />
        </FormField>
        <div className="sm:col-span-2">
          <SubmitButton size="lg" variant="accent" className="max-sm:w-full">
            {W.save}
          </SubmitButton>
        </div>
      </div>
    </ActionForm>
  );
}
