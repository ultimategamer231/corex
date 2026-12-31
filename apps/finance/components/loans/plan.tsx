"use client";

import { useEffect, useMemo, useState } from "react";
import { type Plan, tryLoan } from "@/app/(app)/loans/actions";
import { CardHead } from "@/components/card";
import { LocalPages, useLocalPages } from "@/components/local-pages";
import { Table, TableScroll, Td, Th } from "@/components/table";
import type { PlanInput } from "@/lib/loan-schema";
import { PAGE_ROWS } from "@/lib/pages";
import { showFor } from "@/lib/show";
import { words } from "@/words";

const W = words.loans;
/** So long after the last key the plan is made anew. */
const TYPING = 400;

/** The plan of the loan in the form, made by the database while somebody types (FIN-56). */
export function PlanPreview({
  input,
  currency,
  country,
}: {
  input: PlanInput | null;
  currency: string;
  country: string;
}) {
  const show = useMemo(() => showFor(country), [country]);
  const key = input ? JSON.stringify(input) : "";
  const [made, setMade] = useState<{ key: string; plan: Plan; wrong?: string }>({
    key: "",
    plan: [],
  });
  useEffect(() => {
    if (!key) return;
    let late = false;
    const wait = setTimeout(() => {
      const say = (answer: { plan: Plan } | { wrong: string }) => {
        if (!late) setMade({ key, plan: [], ...answer });
      };
      tryLoan(JSON.parse(key) as PlanInput).then(say, () => {
        say({ wrong: words.status.notSavedOffline });
      });
    }, TYPING);
    return () => {
      late = true;
      clearTimeout(wait);
    };
  }, [key]);
  const plan = key ? made.plan : [];
  const { first, ...pages } = useLocalPages(plan.length);
  const last = plan.at(-1);
  const interest = plan.reduce((sum, s) => sum + s.interest, 0);
  return (
    <TableScroll
      label={W.plan}
      head={
        <div>
          <CardHead id="plan" title={W.plan} />
          <p role="status" className="-mt-2 px-4 pb-4 sm:px-6">
            {key && made.wrong && made.key === key ? (
              <span className="font-medium text-danger">{made.wrong}</span>
            ) : last ? (
              <>
                <span className="block font-medium">
                  {W.planOf(plan.length, show.day(last.due_on))}
                </span>
                <span className="text-muted">{W.planInterest(show.money(interest, currency))}</span>
              </>
            ) : (
              <span className="text-muted">{W.planEmpty}</span>
            )}
          </p>
        </div>
      }
      foot={
        plan.length > PAGE_ROWS ? (
          <div className="flex justify-end border-t border-border px-3 py-1.5">
            <LocalPages label={W.plan} {...pages} />
          </div>
        ) : null
      }
      className={made.key === key ? undefined : "transition-opacity duration-200"}
    >
      {plan.length > 0 ? (
        <Table>
          <thead>
            <tr>
              <Th>{W.due}</Th>
              <Th numeric>{W.payment}</Th>
              <Th numeric>{W.interest}</Th>
              <Th numeric className="@max-sm:hidden">
                {W.after}
              </Th>
            </tr>
          </thead>
          <tbody>
            {plan.slice(first, first + PAGE_ROWS).map((s) => (
              <tr key={s.n}>
                <Td className="whitespace-nowrap">{show.day(s.due_on)}</Td>
                <Td numeric className="font-semibold">
                  {show.amount(s.part + s.interest, currency)}
                </Td>
                <Td numeric>{show.amount(s.interest, currency)}</Td>
                <Td numeric className="@max-sm:hidden">
                  {show.amount(s.left_minor, currency)}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : null}
    </TableScroll>
  );
}
