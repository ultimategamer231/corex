type Named = {
  number: number | null;
  prefix?: string | null;
  series?: string | null;
  old_number?: string | null;
};

/** "INV-000012", the way the database writes it on the document (full_number). */
export const fullName = (prefix: string, number: number) =>
  `${prefix}${String(number).padStart(6, "0")}`;

/** What an invoice is called: its number in the old books, or ours with the series of a device. */
export const invoiceName = (i: Named): string =>
  i.old_number ?? fullName(`${i.prefix ?? "INV-"}${i.series ? `${i.series}-` : ""}`, i.number ?? 0);
