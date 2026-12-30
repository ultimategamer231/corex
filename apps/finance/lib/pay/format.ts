// Which columns the file for the bank has. The client chooses them, because every bank wants its own.
import { z } from "zod";
import { words } from "@/words";

const W = words.paying;

export const PAY_FIELDS = [
  "holder",
  "number",
  "company",
  "branch",
  "amount",
  "currency",
  "reference",
  "name",
  "day",
  "line",
  "text",
] as const;
export type PayField = (typeof PAY_FIELDS)[number];
/** A bank reads this file, and somebody opens it in Excel first: no text may begin like a formula. */
const plain = (longest: number) =>
  z
    .string()
    .trim()
    .max(longest)
    .regex(/^(?![=+@-])/, W.errors.columns);
export const payColumn = z.object({
  field: z.enum(PAY_FIELDS),
  title: plain(60).default(""),
  text: plain(60).default(""),
});
export type PayColumn = z.infer<typeof payColumn>;
export const SEPARATORS = [",", ";", "tab"] as const;
export type PayFormat = {
  kind: "xlsx" | "csv";
  separator: (typeof SEPARATORS)[number];
  with_titles: boolean;
  columns: PayColumn[];
};
export const USUAL_FORMAT: PayFormat = {
  kind: "xlsx",
  separator: ",",
  with_titles: true,
  columns: (
    ["holder", "number", "company", "branch", "amount", "currency", "reference"] as const
  ).map((field) => ({ field, title: W.setup.fields[field], text: "" })),
};
