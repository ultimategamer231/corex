"use server";

import type { FormState } from "@corex/product/form-state";
import { SheetError } from "@corex/core/xlsx-read";
import { z } from "zod";
import { must, runAction, uuid } from "@/lib/action";
import { getBusiness } from "@/lib/business";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import type { LineRow, OpenRow } from "@/lib/starting";
import { startingWork } from "@/lib/starting";
import { loadStartingAccounts } from "@/lib/starting-data";
import {
  FileProblem,
  type LeftOut,
  MAX_FILE_BYTES,
  readBalances,
  readOpen,
} from "@/lib/starting-files";
import { words } from "@/words";

const W = words.starting;
const cell = z.string().max(200);
const openRows = z
  .array(
    z.object({
      key: cell,
      name: cell,
      number: cell,
      date: cell,
      due: cell,
      currency: cell,
      amount: cell,
    }),
  )
  .max(5000);
const draftSchema = z.object({
  lines: z
    .array(
      z.object({
        key: cell,
        account: z.union([z.uuid(), z.literal("")]),
        currency: cell,
        debit: cell,
        credit: cell,
        worth: cell,
        unknown: cell.optional(),
      }),
    )
    .max(2000),
  open: openRows,
  bills: openRows.default([]),
  worths: z.record(z.string().regex(/^(bills_)?[A-Z]{3}$/), cell),
});

const draftText = z.string().transform((text, ctx) => {
  try {
    return draftSchema.parse(JSON.parse(text));
  } catch {
    ctx.addIssue(W.errors.nothing);
    return z.NEVER;
  }
});

/** Books the starting balances; the same ones sent twice are one (FIN-13). */
export async function bookStart(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: MANAGER,
      schema: z.object({ id: uuid(), draft: draftText }),
      revalidate: ["/"],
    },
    async ({ id, draft }, { supabase }) => {
      const business = await getBusiness();
      const { customers, suppliers } = await loadStartingAccounts(supabase);
      const work = startingWork(draft, {
        main: business.main_currency,
        country: business.country,
        day: business.books_start,
        customers,
        suppliers,
      });
      const missing = work.problems.size;
      if (missing > 0) return { status: "error", message: W.problems(missing) };
      if (work.lines.length === 0) return { status: "error", message: W.errors.nothing };
      must(
        await supabase.rpc("book_starting_balances", {
          p_id: id,
          p_lines: work.lines,
          p_open: work.open.list,
          p_bills: work.bills.list,
        }),
      );
      return W.done;
    },
  );
}

export async function takeBackStart(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: MANAGER,
      schema: z.object({
        id: uuid(),
        reason: z.string().trim().min(1, words.money.errors.reason).max(500),
      }),
      revalidate: ["/"],
    },
    async ({ id, reason }, { supabase }) => {
      must(await supabase.rpc("take_back_starting_balances", { p_id: id, p_reason: reason }));
      return W.takenBack;
    },
  );
}

type Read =
  | { error: string }
  | { lines: LineRow[]; leftOut: LeftOut[] }
  | { open: OpenRow[]; leftOut: LeftOut[] };

/** Reads a file into rows for the form. Nothing of it is kept or booked. */
export async function readStartingFile(formData: FormData): Promise<Read> {
  const { supabase } = await requireRoles(MANAGER);
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: W.errors.file };
  if (file.size > MAX_FILE_BYTES) return { error: W.errors.fileSize };
  const data = Buffer.from(await file.arrayBuffer());
  const business = await getBusiness();
  const context = { main: business.main_currency, country: business.country };
  try {
    const what = formData.get("what");
    if (what === "open" || what === "bills") {
      const { rows, leftOut } = readOpen(what, file.name, data, context);
      return { open: rows, leftOut };
    }
    const { all } = await loadStartingAccounts(supabase);
    const { rows, leftOut } = readBalances(file.name, data, all, context);
    return { lines: rows, leftOut };
  } catch (error) {
    if (error instanceof FileProblem || error instanceof SheetError)
      return { error: error.message };
    throw error;
  }
}
