/** One CSV cell. Leading = + - @ would run as formulas in spreadsheets, so they are quoted. */
export function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** A CSV file with Windows line endings, as spreadsheets expect. */
export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** A CSV download response. */
export function csvResponse(csv: string, filename: string): Response {
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

/** The database answers with at most this many rows at once, without saying so. */
const STEP = 1000;

/** The rows of an export, up to `most`, read in steps. `page` needs an order without ties. */
export async function exportRows<T>(
  most: number,
  page: (range: { offset: number; limit: number }) => Promise<{ rows: T[] }>,
): Promise<T[]> {
  const all: T[] = [];
  while (all.length < most) {
    const limit = Math.min(STEP, most - all.length);
    const { rows } = await page({ offset: all.length, limit });
    all.push(...rows);
    if (rows.length < limit) break;
  }
  return all;
}
