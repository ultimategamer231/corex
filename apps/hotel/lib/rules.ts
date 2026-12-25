import { rows } from "@corex/product/queries";
import { cache } from "react";
import { getSession } from "./session";

/** The rules of the house: times, limits and tax. Read once per request. */
export const getRules = cache(async () => {
  const { supabase } = await getSession();
  const rules = await supabase.from("rules").select("*").maybeSingle().then(rows);
  if (!rules) throw new Error("This hotel has no rules row; run the migrations again.");
  return rules;
});
export type Rules = Awaited<ReturnType<typeof getRules>>;

/** "14:00" from a database time. */
export const hour = (time: string) => time.slice(0, 5);

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/** "Friday and Saturday"; a list of more days has commas. */
export function dayNames(days: readonly number[]): string {
  const names = [...days].sort((a, b) => a - b).map((d) => WEEKDAYS[d] ?? "");
  if (names.length < 2) return names[0] ?? "No nights";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** The nights with the usual price, in words. */
export function weekNights(weekend: readonly number[]): string {
  if (weekend.length === 0) return "Every night";
  if (weekend.length === 2 && weekend.includes(5) && weekend.includes(6))
    return "Sunday to Thursday";
  return "Other nights";
}
