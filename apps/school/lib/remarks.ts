// Remarks on report cards, written for a whole class at once.

export const REMARK_LENGTH = 500;

/** The remarks in the form (`remark_<student>`) that differ from what is saved. */
export function remarkChanges(
  values: Record<string, unknown>,
  saved: ReadonlyMap<string, string | null>,
): { changed: { student: string; remark: string }[]; emptied: number } {
  const changed: { student: string; remark: string }[] = [];
  let emptied = 0;
  for (const [student, old] of saved) {
    const value = values[`remark_${student}`];
    if (typeof value !== "string") continue;
    // Browsers send line breaks as CRLF.
    const remark = value.replace(/\r\n/g, "\n").trim().slice(0, REMARK_LENGTH);
    if (remark === (old ?? "")) continue;
    if (remark === "") emptied += 1;
    else changed.push({ student, remark });
  }
  return { changed, emptied };
}
