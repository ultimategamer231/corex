import { documentNumber } from "@corex/pdf/format";

/** What an invoice is called: its number in the old books, or ours with the series of a device. */
export function invoiceName(i: {
  number: number | null;
  series?: string | null;
  old_number?: string | null;
}): string {
  if (i.old_number) return i.old_number;
  const plain = documentNumber("INV", i.number ?? 0);
  return i.series ? plain.replace("-", `-${i.series}-`) : plain;
}
