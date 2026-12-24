"use server";

import { SheetError } from "@corex/core/xlsx-read";
import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { z } from "zod";
import { ActionError, must, runAction } from "@/lib/action";
import { getBranches } from "@/lib/branches";
import {
  dateOrder,
  guessColumns,
  type ImportNote,
  MAX_FILE_BYTES,
  readPeople,
  readSheet,
} from "@/lib/import";
import { type ImportField, isImportField } from "@/lib/import-fields";
import { getSettings } from "@/lib/org";
import { OFFICE } from "@/lib/roles";
import { checkbox } from "@/lib/schemas";
import { productEnv } from "@corex/product/env";

/** What the file holds and what would happen. The file itself is never kept. */
export type ImportResult = {
  columns: { name: string; example: string; field: ImportField | null }[];
  /** Only the person can know whether 03/04 is in April or in March. */
  unclearDates: boolean;
  /** Unclear, and not answered yet: nothing can be saved. */
  askDates: boolean;
  added: number;
  filled: number;
  known: number;
  /** Rows with the name of somebody who has another phone number. */
  sameName: { line: number; number: string }[];
  notes: ImportNote[];
  newDepartments: string[];
  saved: boolean;
};
export type ImportState = { error?: string; result?: ImportResult };

const importSchema = z.object({
  step: z.enum(["check", "save"]),
  dates: z.enum(["day", "month"]).optional().catch(undefined),
  update: checkbox,
  branch: z.uuid().optional(),
});

/**
 * Reads the file and says what would happen; with `step` "save" it does so. The browser
 * sends the file both times, so nothing about people waits on the server in between.
 */
export async function importMembers(
  _previous: ImportState,
  formData: FormData,
): Promise<ImportState> {
  let result: ImportResult | undefined;
  const outcome = await runAction(
    formData,
    { roles: OFFICE, schema: importSchema },
    async (d, { supabase }) => {
      const file = formData.get("file");
      if (!(file instanceof File) || file.size === 0) throw new ActionError("Choose a file first.");
      if (file.size > MAX_FILE_BYTES)
        throw new ActionError("This file is larger than 3 MB. Bring it in in parts.");
      if (d.step === "save" && productEnv().demo)
        throw new ActionError(
          "In the demo you can check a file, but not save it: everybody would see your people.",
        );
      const { all, current } = await getBranches();
      const branch =
        all.find((b) => b.id === d.branch) ?? current ?? (all.length === 1 ? all[0] : null);
      if (!branch) throw new ActionError("Choose a branch.");
      let sheet: ReturnType<typeof readSheet>;
      try {
        sheet = readSheet(file.name, Buffer.from(await file.arrayBuffer()));
      } catch (error) {
        if (error instanceof SheetError) throw new ActionError(error.message);
        throw error;
      }
      const chosen = sheet.header.map((_, i) => formData.get(`column-${i}`));
      const columns = chosen.every((c) => c === null)
        ? guessColumns(sheet.header)
        : chosen.map((c) => (isImportField(c) ? c : null));
      const used = columns.filter((c) => c !== null);
      if (new Set(used).size !== used.length)
        throw new ActionError("Two columns are set to the same thing. Change one of them.");
      const named =
        used.includes("full_name") || (used.includes("first_name") && used.includes("last_name"));
      const values = (["birth_date", "joined_on"] as const).flatMap((field) => {
        const at = columns.indexOf(field);
        return at < 0 ? [] : sheet.rows.map((r) => r.cells[at] ?? "");
      });
      const order = dateOrder(values);
      const askDates = order === "ask" && !d.dates;
      const { timezone } = await getSettings();
      const { people, notes } = named
        ? readPeople(
            sheet,
            columns,
            order === "day" || order === "month" ? order : (d.dates ?? "day"),
            todayIso(timezone),
          )
        : { people: [], notes: [] };
      if (d.step === "save" && (!named || askDates || people.length === 0))
        throw new ActionError("Check the file first.");
      const answers =
        people.length === 0
          ? []
          : must(
              await supabase.rpc("import_members", {
                p_branch: branch.id,
                p_rows: people,
                p_update: d.update,
                p_save: d.step === "save",
              }),
            );
      const departments = rows(
        await supabase
          .from("departments")
          .select("name")
          .eq("branch_id", branch.id)
          .eq("active", true),
      );
      const known = new Set(departments.map((x) => x.name.trim().toLowerCase()));
      const newDepartments = new Map<string, string>();
      for (const name of people.flatMap((p) => p.departments))
        if (!known.has(name.toLowerCase())) newDepartments.set(name.toLowerCase(), name);
      const count = (kind: string) => answers.filter((a) => a.result === kind).length;
      const sameName = answers.filter((a) => a.result === "same_name");
      result = {
        columns: sheet.header.map((name, i) => ({
          name: name || `Column ${i + 1}`,
          example: sheet.rows.find((r) => r.cells[i])?.cells[i]?.slice(0, 40) ?? "",
          field: columns[i] ?? null,
        })),
        unclearDates: order === "ask",
        askDates,
        added: count("added") + sameName.length,
        filled: count("filled"),
        known: count("known"),
        sameName: sameName.map((a) => ({ line: a.line, number: a.other })),
        notes,
        newDepartments: [...newDepartments.values()],
        saved: d.step === "save",
      };
    },
  );
  if (outcome.status === "error") return { error: outcome.message ?? "Please try again." };
  return { result };
}
