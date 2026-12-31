"use client";

import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { useMemo, useState } from "react";
import { billHours } from "@/app/(app)/projects/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD, CardHead } from "@/components/card";
import { LocalPages, useLocalPages } from "@/components/local-pages";
import { FieldError } from "@/components/money/fields";
import { type Choice, options } from "@/components/money/options";
import { AmountField } from "@/components/money/plain-amount";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { timeText } from "@/lib/hours";
import { PAGE_ROWS } from "@/lib/pages";
import { showFor } from "@/lib/show";
import { words } from "@/words";

const W = words.projects.bill;
const H = words.hours;

export type OpenHours = { id: string; day: string; who: string; minutes: number; note: string };

/** Which approved hours go on the invoice. Choices stay when somebody turns a page. */
export function BillForm({
  id,
  project,
  hours,
  price,
  currency,
  currencies,
  taxes,
  tax,
  categories,
  country,
}: {
  id: string;
  project: { id: string; name: string };
  hours: OpenHours[];
  price: string;
  currency: string;
  currencies: string[];
  taxes: Choice[];
  tax: string;
  categories: Choice[];
  country: string;
}) {
  const [chosen, setChosen] = useState(() => new Set(hours.map((h) => h.id)));
  const pages = useLocalPages(hours.length);
  const show = useMemo(() => showFor(country), [country]);
  const minutes = hours.reduce((sum, h) => sum + (chosen.has(h.id) ? h.minutes : 0), 0);
  const toggle = (hour: string, on: boolean) =>
    setChosen((old) => {
      const next = new Set(old);
      if (on) next.add(hour);
      else next.delete(hour);
      return next;
    });
  return (
    <ActionForm action={billHours} resetOnSuccess={false} aria-label={W.title} className="gap-5">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="project" value={project.id} />
      <input type="hidden" name="hours" value={[...chosen].join(",")} />
      <div className={`${CARD} grid gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6 xl:grid-cols-4`}>
        <AmountField name="price" label={W.price} value={price} />
        <FormField name="currency" label={words.selling.currency} required>
          <Select defaultValue={currency}>
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </FormField>
        <FormField name="per" label={W.per} className="sm:col-span-2">
          <Select defaultValue="one">
            {Object.entries(W.pers).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField name="text" label={W.text} className="sm:col-span-2">
          <Input maxLength={400} autoComplete="off" defaultValue={W.textStart(project.name)} />
        </FormField>
        {taxes.length > 0 ? (
          <FormField name="tax" label={W.tax}>
            <Select defaultValue={tax}>
              <option value="">{words.selling.noTax}</option>
              {options(taxes)}
            </Select>
          </FormField>
        ) : null}
        {categories.length > 0 ? (
          <FormField name="account" label={W.category}>
            <Select defaultValue={categories[0]?.id}>{options(categories)}</Select>
          </FormField>
        ) : null}
      </div>
      <TableScroll
        label={W.list}
        head={
          <CardHead id="open-hours" title={W.list} line>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setChosen(new Set(hours.map((h) => h.id)))}
            >
              {W.all}
            </Button>
          </CardHead>
        }
        foot={<LocalPages {...pages} label={W.list} />}
      >
        <Table>
          <thead>
            <tr>
              <Th className="w-11">
                <span className="sr-only">{H.chooseHead}</span>
              </Th>
              <Th>{H.day}</Th>
              <Th className="@max-lg:hidden">{H.person}</Th>
              <Th className="@max-2xl:hidden">{H.note}</Th>
              <Th numeric>{H.time}</Th>
            </tr>
          </thead>
          <tbody>
            {hours.slice(pages.first, pages.first + PAGE_ROWS).map((h) => (
              <tr key={h.id}>
                <Td className="py-0">
                  <label className="grid size-11 cursor-pointer place-items-center">
                    <input
                      type="checkbox"
                      className="size-5 accent-primary"
                      checked={chosen.has(h.id)}
                      onChange={(e) => toggle(h.id, e.target.checked)}
                    />
                    <span className="sr-only">{H.chooseOne(h.who, show.day(h.day))}</span>
                  </label>
                </Td>
                <Td>
                  <span className="whitespace-nowrap">{show.day(h.day)}</span>
                  <span className="block text-sm text-muted @lg:hidden">{h.who}</span>
                </Td>
                <Td className="@max-lg:hidden">{h.who}</Td>
                <Td className="max-w-80 truncate @max-2xl:hidden">{h.note}</Td>
                <Td numeric>{timeText(h.minutes)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableScroll>
      <FieldError name="hours" />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p aria-live="polite" className="text-lg font-semibold tabular-nums">
          {W.chosen(timeText(minutes))}
        </p>
        <SubmitButton variant="accent" size="lg" className="max-sm:w-full">
          {W.make}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
