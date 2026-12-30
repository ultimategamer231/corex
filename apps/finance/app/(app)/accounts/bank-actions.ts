"use server";

import type { FormState } from "@corex/product/form-state";
import { SheetError } from "@corex/core/xlsx-read";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formObject, must, runAction, uuid } from "@/lib/action";
import { minorOf } from "@/lib/amounts";
import {
  type Columns,
  type FileTable,
  ROLES_OF_COLUMNS,
  type StatementLine,
} from "@/lib/bank/columns";
import { companies, fetchLines } from "@/lib/bank/connect";
import { readStatement } from "@/lib/bank/read";
import { seal } from "@/lib/bank/seal";
import { getBusiness, getShow } from "@/lib/business";
import { FieldError, fieldState } from "@/lib/entries";
import { loadAccounts } from "@/lib/finance";
import { rateDivides, rateText } from "@/lib/rates";
import { MANAGER, OWNER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { FileProblem, MAX_FILE_BYTES } from "@/lib/starting-files";
import type { FinanceDb } from "@/lib/supabase";
import { getAdminSupabase } from "@/lib/supabase";
import { words } from "@/words";

const W = words.bank;
const E = W.errors;

/** "-1,250.50", "0" or an amount: a balance can be nothing, and less than nothing. */
function balanceOf(typed: string, currency: string, country: string): number | null {
  const text = typed.trim();
  const less = /^[-–−]/.test(text);
  const value = text.replace(/^[-–−]\s*/, "");
  if (/^0+([.,]0*)?$/.test(value)) return 0;
  const minor = minorOf(value, currency, country);
  return minor === null ? null : less ? -minor : minor;
}
const json = <T>(schema: z.ZodType<T>, message: string) =>
  z.string({ error: message }).transform((text, ctx) => {
    try {
      const read = schema.safeParse(JSON.parse(text));
      if (read.success) return read.data;
    } catch {
      // Said below.
    }
    ctx.addIssue(message);
    return z.NEVER;
  });

// Bringing a statement in --------------------------------------------------------------------------------

const columnsSchema: z.ZodType<Columns> = z.object({
  roles: z.array(z.enum(ROLES_OF_COLUMNS)).max(60),
  order: z.enum(["dmy", "mdy"]),
});
const fileFields = z.object({
  account: uuid(),
  /** What each column is, when somebody chose it. */
  columns: json(columnsSchema, E.columns).optional(),
  header: z.string().max(4000).optional(),
});

async function read(db: FinanceDb, formData: FormData, d: z.output<typeof fileFields>) {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) throw new FileProblem(E.file);
  if (file.size > MAX_FILE_BYTES) throw new FileProblem(E.big);
  const [account, { country }, remembered] = await Promise.all([
    loadAccounts(db).then((all) => all.find((a) => a.id === d.account)),
    getBusiness(),
    db
      .from("bank_columns")
      .select("header, columns")
      .eq("account_id", d.account)
      .maybeSingle()
      .then(({ data }) =>
        data ? { header: data.header, columns: data.columns as unknown as Columns } : null,
      ),
  ]);
  if (!account) throw new FileProblem(words.money.errors.account);
  const chosen =
    d.columns && d.header !== undefined ? { header: d.header, columns: d.columns } : remembered;
  try {
    const data = Buffer.from(await file.arrayBuffer());
    return {
      ...readStatement(file.name, data, { currency: account.currency, country }, chosen),
      account,
      name: file.name,
    };
  } catch (error) {
    if (error instanceof SheetError) throw new FileProblem(error.message);
    throw error;
  }
}

export type Preview = {
  table: FileTable | null;
  problem: string | null;
  notice: string | null;
  lines: Pick<StatementLine, "day" | "amount" | "text">[];
  opening: number | null;
  closing: number | null;
  leftOut: { line: number; why: string }[];
  /** The first statement of the account needs the balance before it. */
  needsOpening: boolean;
};

/** Shows what is in a file. Nothing of it is kept. */
export async function lookAtStatement(formData: FormData): Promise<Preview | { error: string }> {
  const { supabase } = await requireRoles(MANAGER);
  const d = fileFields.safeParse(formObject(formData));
  if (!d.success) return { error: E.file };
  try {
    const found = await read(supabase, formData, d.data);
    const { data: start } = await supabase
      .from("bank_starts")
      .select("first_day")
      .eq("account_id", d.data.account)
      .maybeSingle();
    const { statement } = found;
    const first = statement.lines.reduce((min, l) => (l.day < min ? l.day : min), "9999");
    return {
      table: found.table,
      problem: found.problem,
      notice: found.notice ?? null,
      lines: statement.lines.map(({ day, amount, text }) => ({ day, amount, text })),
      opening: statement.opening,
      closing: statement.closing,
      leftOut: statement.leftOut.slice(0, 5),
      needsOpening: statement.opening === null && (!start || first < start.first_day),
    };
  } catch (error) {
    if (error instanceof FileProblem) return { error: error.message };
    throw error;
  }
}

/** Reads the same file again on the server and brings its lines in; one that is known counts once. */
export async function bringIn(_p: FormState, formData: FormData): Promise<FormState> {
  let open: string | null = null;
  const result = await runAction(
    formData,
    {
      roles: MANAGER,
      schema: fileFields.extend({ id: uuid(), opening: z.string().max(40).optional() }),
      revalidate: ["/"],
    },
    async (d, { supabase }) => {
      let found: Awaited<ReturnType<typeof read>>;
      try {
        found = await read(supabase, formData, d);
      } catch (error) {
        if (error instanceof FileProblem) return { status: "error", message: error.message };
        throw error;
      }
      if (found.problem) return { status: "error", message: found.problem };
      const { statement, table } = found;
      const { country } = await getBusiness();
      const opening = d.opening
        ? balanceOf(d.opening, found.account.currency, country)
        : statement.opening;
      if (d.opening && opening === null) return fieldState(new FieldError("opening", E.before));
      const { data, error } = await supabase.rpc("take_statement", {
        p_id: d.id,
        p_account_id: d.account,
        p: {
          source: statement.source,
          file_name: found.name.slice(-200),
          from: statement.from,
          to: statement.to,
          opening,
          closing: statement.closing,
          lines: statement.lines,
          ...(table ? { header: table.header, columns: table.columns } : {}),
        },
      });
      if (error?.details === "opening") return fieldState(new FieldError("opening", E.before));
      const taken = must({ data, error }) as {
        new: number;
        known: number;
        late: number;
        gap: number | null;
      };
      const query = new URLSearchParams({ new: String(taken.new), known: String(taken.known) });
      if (taken.late) query.set("late", String(taken.late));
      if (taken.gap) query.set("gap", String(taken.gap));
      open = `/accounts/${d.account}/match?${query.toString()}`;
    },
  );
  if (open && result.status === "success") redirect(open);
  return result;
}

export async function removeStatement(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: z.object({ id: uuid() }), revalidate: ["/"] },
    async ({ id }, { supabase }) => {
      must(await supabase.rpc("take_back_statement", { p_id: id }));
      return W.removed;
    },
  );
}

// Matching ---------------------------------------------------------------------------------------------------

const entriesField = json(
  z
    // Empty when lines of the bank cancel each other. The database wants two rows at least.
    .array(z.object({ entry: z.uuid(), line: z.number().int() }))
    .max(500),
  E.pick,
);
const linesField = json(z.array(z.uuid()).max(100), E.pick);

/** One line of the bank with what makes it in the books. */
export async function matchLine(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: MANAGER,
      schema: z.object({
        id: uuid(),
        account: uuid(),
        line: uuid(),
        /** More lines of the bank that belong with it: a transfer and its fee. */
        lines: linesField.default([]),
        entries: entriesField,
        how: z.enum(["person", "suggested"]).default("person"),
      }),
      revalidate: ["/"],
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("match_lines", {
          p_id: d.id,
          p_account_id: d.account,
          p_line_ids: [d.line, ...d.lines],
          p_entries: d.entries,
          p_how: d.how,
        }),
      );
      return W.matchedOne;
    },
  );
}

export async function matchSure(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: z.object({ account: uuid() }), revalidate: ["/"] },
    async ({ account }, { supabase }) =>
      W.sureDone(must(await supabase.rpc("match_sure", { p_account_id: account }))),
  );
}

const optional = z.union([uuid(), z.literal("")]).optional();
const enterSchema = z.object({
  id: uuid(),
  line: uuid(),
  as: z.enum(["money", "move", "invoice", "bill", "difference"]),
  category_id: optional,
  contact: optional,
  account_id: optional,
  document: optional,
  entries: entriesField.optional(),
  amount: z.string().max(40).optional(),
  memo: z.string().trim().max(500).optional(),
  fx_rate: rateText,
  fx_divides: rateDivides,
  rule: z.string().optional(),
  rule_words: z.string().trim().max(120).optional(),
});

/** A line of the bank that is not in the books yet: entered and matched in one step. */
export async function enterLine(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: enterSchema, revalidate: ["/"] },
    async (d, { supabase }) => {
      const wrong = (field: string, message: string) => fieldState(new FieldError(field, message));
      const line = must(
        await supabase
          .from("statement_lines")
          .select("amount_minor, account_id")
          .eq("id", d.line)
          .maybeSingle(),
      ) as { amount_minor: number; account_id: string } | null;
      if (!line) return { status: "error", message: E.unreadable };
      const amount = Math.abs(Number(line.amount_minor));
      const p: Record<string, string | number | boolean | null | object> = {
        as: d.as,
        memo: d.memo || null,
        rate: d.fx_rate,
        divides: d.fx_divides,
      };
      if (d.as === "money" || d.as === "difference") {
        if (!d.category_id) return wrong("category_id", E.category);
        if (d.as === "money") {
          p.parts = [{ account: d.category_id, amount }];
          p.contact = d.contact || null;
        } else {
          if (!d.entries) return { status: "error", message: E.pick };
          p.account = d.category_id;
          p.entries = d.entries;
        }
      } else if (d.as === "move") {
        if (!d.account_id) return wrong("account_id", E.account);
        p.account = d.account_id;
        const other = (await loadAccounts(supabase)).find((a) => a.id === d.account_id);
        const own = (await loadAccounts(supabase)).find((a) => a.id === line.account_id);
        if (other && own && other.currency !== own.currency) {
          const { country } = await getBusiness();
          const minor = minorOf(d.amount ?? "", other.currency, country);
          if (minor === null) return wrong("amount", words.money.errors.amount);
          p.amount = minor;
        }
      } else {
        if (!d.document) return wrong("document", E.paper);
        p.document = d.document;
      }
      const wantsRule = d.as === "money" && d.rule === "on";
      if (wantsRule && (d.rule_words ?? "").length < 2) return wrong("rule_words", E.words);
      must(await supabase.rpc("enter_line", { p_id: d.id, p_line_id: d.line, p: p as never }));
      if (wantsRule)
        must(
          await supabase.rpc("save_bank_rule", {
            p_id: d.id,
            p: {
              contains: d.rule_words ?? "",
              direction: Number(line.amount_minor) > 0 ? "in" : "out",
              category: d.category_id ?? "",
              contact: d.contact || null,
              memo: d.memo || null,
            },
          }),
        );
      return W.enteredOne;
    },
  );
}

export async function leaveOut(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: MANAGER,
      schema: z.object({ line: uuid(), reason: z.string().trim().min(1, E.reason).max(500) }),
      revalidate: ["/"],
    },
    async ({ line, reason }, { supabase }) => {
      must(await supabase.rpc("leave_out_line", { p_line_id: line, p_reason: reason }));
      return W.leftOutDone;
    },
  );
}
export async function takeIn(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: z.object({ line: uuid() }), revalidate: ["/"] },
    async ({ line }, { supabase }) => {
      // Null takes it in again.
      must(await supabase.rpc("leave_out_line", { p_line_id: line, p_reason: null as never }));
      return W.takenIn;
    },
  );
}

export async function undoMatch(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: z.object({ id: uuid() }), revalidate: ["/"] },
    async ({ id }, { supabase }) => {
      must(await supabase.rpc("undo_match", { p_id: id }));
      return W.undone;
    },
  );
}

export async function removeRule(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: z.object({ id: uuid() }), revalidate: ["/"] },
    async ({ id }, { supabase }) => {
      must(await supabase.rpc("delete_bank_rule", { p_id: id }));
      return W.ruleRemoved;
    },
  );
}

// Finishing ------------------------------------------------------------------------------------------------------

export async function finishMatching(_p: FormState, formData: FormData): Promise<FormState> {
  let open: string | null = null;
  const result = await runAction(
    formData,
    {
      roles: MANAGER,
      schema: z.object({
        id: uuid(),
        account: uuid(),
        day: z.iso.date({ error: E.dayField }),
        balance: z.string({ error: E.balance }).trim().min(1, E.balance).max(40),
        reason: z.string().trim().max(500).optional(),
      }),
      revalidate: ["/"],
    },
    async (d, { supabase }) => {
      const account = (await loadAccounts(supabase)).find((a) => a.id === d.account);
      const { country } = await getBusiness();
      const balance = account ? balanceOf(d.balance, account.currency, country) : null;
      if (!account || balance === null) return fieldState(new FieldError("balance", E.balance));
      const { data, error } = await supabase.rpc("finish_matching", {
        p_id: d.id,
        p_account_id: d.account,
        p_day: d.day,
        p_bank_minor: balance,
        p_reason: d.reason,
      });
      if (error?.details === "start") return fieldState(new FieldError("reason", error.message));
      const off = /"lines": ?(-?\d+)/.exec(error?.details ?? "")?.[1];
      if (off) {
        const show = await getShow();
        return fieldState(new FieldError("balance", E.notThis(show.money(off, account.currency))));
      }
      must({ data, error });
      open = `/accounts/${d.account}/matched/${d.id}?done=finished`;
    },
  );
  if (open && result.status === "success") redirect(open);
  return result;
}

export async function takeBackReport(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: MANAGER,
      schema: z.object({ id: uuid(), reason: z.string().trim().min(1, E.reason).max(500) }),
      revalidate: ["/"],
    },
    async ({ id, reason }, { supabase }) => {
      must(await supabase.rpc("take_back_matching", { p_id: id, p_reason: reason }));
      return W.takenBackDone;
    },
  );
}

// Counting cash -----------------------------------------------------------------------------------------------------

const piecesField = json(
  z
    .array(
      z.object({
        value: z.number().int().positive(),
        pieces: z.number().int().min(0).max(1_000_000),
      }),
    )
    .max(40),
  E.pieces,
);

export async function countCash(_p: FormState, formData: FormData): Promise<FormState> {
  let open: string | null = null;
  const result = await runAction(
    formData,
    {
      roles: MANAGER,
      schema: z.object({
        id: uuid(),
        account: uuid(),
        day: z.iso.date({ error: E.dayField }),
        counted: z.string({ error: E.count }).trim().min(1, E.count).max(40),
        seen: z.coerce.number().int(),
        reason: z.string().trim().max(500).optional(),
        pieces: piecesField.optional(),
        fx_rate: rateText,
        fx_divides: rateDivides,
      }),
      revalidate: ["/"],
    },
    async (d, { supabase }) => {
      const account = (await loadAccounts(supabase)).find((a) => a.id === d.account);
      const { country } = await getBusiness();
      const counted = account ? balanceOf(d.counted, account.currency, country) : null;
      if (counted === null || counted < 0) return fieldState(new FieldError("counted", E.count));
      const used = d.pieces?.filter((p) => p.pieces > 0) ?? [];
      // Written down only when they make the amount.
      const make =
        used.reduce((sum, p) => sum + p.value * p.pieces, 0) === counted && used.length > 0;
      const { data, error } = await supabase.rpc("count_cash", {
        p_id: d.id,
        p_account_id: d.account,
        p_day: d.day,
        p_counted_minor: counted,
        p_books_seen: d.seen,
        p_reason: d.reason,
        ...(make ? { p_pieces: used } : {}),
        ...(d.fx_rate ? { p_rate: Number(d.fx_rate), p_rate_divides: d.fx_divides } : {}),
      });
      if (error?.details === "reason") return fieldState(new FieldError("reason", error.message));
      must({ data, error });
      open = `/accounts/${d.account}/counts/${d.id}?done=counted`;
    },
  );
  if (open && result.status === "success") redirect(open);
  return result;
}

/** What the books say on another day, for the form. */
export async function booksOn(account: string, day: string): Promise<number | null> {
  const { supabase } = await requireRoles(MANAGER);
  if (!z.uuid().safeParse(account).success || !z.iso.date().safeParse(day).success) return null;
  const { data } = await supabase.rpc("balance_of", { p_account_id: account, p_day: day });
  return data;
}

// A connected bank -------------------------------------------------------------------------------------------------------

/** The key goes to the server once and is kept encrypted; nobody reads it again (FIN-62). */
export async function connectBank(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OWNER,
      demoBlocked: true,
      schema: z.object({
        account: uuid(),
        company: z.string({ error: E.company }).min(1, E.company),
        key: z.string({ error: E.key }).trim().min(1, E.key).max(500),
      }),
      revalidate: ["/"],
    },
    async ({ account, company, key }, { member }) => {
      if (!companies().some((c) => c.id === company))
        return fieldState(new FieldError("company", E.company));
      must(
        await getAdminSupabase().rpc("save_connection", {
          p_account_id: account,
          p_company: company,
          p_cipher: seal(key, account),
          p_actor: member.userId,
        }),
      );
      return W.connectedDone;
    },
  );
}

export async function askBank(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, demoBlocked: true, schema: z.object({ account: uuid() }), revalidate: ["/"] },
    async ({ account }) => {
      const [done] = await fetchLines(getAdminSupabase(), { account });
      if (!done || done.trouble)
        return { status: "error", message: done?.trouble === "refused" ? E.refused : E.connection };
      return W.done(done.fresh, 0);
    },
  );
}

export async function disconnectBank(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, demoBlocked: true, schema: z.object({ account: uuid() }), revalidate: ["/"] },
    async ({ account }, { supabase }) => {
      must(await supabase.rpc("end_connection", { p_account_id: account }));
      return W.disconnected;
    },
  );
}
