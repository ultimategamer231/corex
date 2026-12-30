// A figure of a report as people read it, the same on the screen and on paper.
import type { Show } from "../show";
import type { Sheet, Value } from "./sheet";

export function written(value: Value | undefined, sheet: Pick<Sheet, "currency">, show: Show) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if ("minor" in value)
    // Its own currency is said beside the figure.
    return value.currency && value.currency !== sheet.currency
      ? show.money(value.minor, value.currency)
      : show.amount(value.minor, sheet.currency);
  if ("day" in value) return show.day(value.day);
  if ("percent" in value) return `${show.figure(Math.round(value.percent * 10) / 10)}%`;
  return show.figure(Math.round(value.count * 10_000) / 10_000);
}
