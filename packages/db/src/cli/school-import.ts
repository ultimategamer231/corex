// pnpm school:import --schema <name> --file <students.csv> [--project <label>]
//   [--dates day-first|month-first] [--save yes]
// Moves a High School's students and guardians in from Excel (docs/import-students.md).
// Without --save it only checks and reports. One wrong row stops the whole file. The report
// names rows and columns, never what they say. Run it on your own computer: the file holds
// personal data and must never be in the repository or in GitHub Actions.
import { readFileSync } from "node:fs";
import { z } from "zod";
import { connect } from "../db.ts";
import { databaseUrl } from "../env.ts";
import { importStudents, type Problem, readStudents } from "../import/students.ts";
import { parseOptions, run } from "./args.ts";

const options = parseOptions(
  "school:import --schema <name> --file <students.csv> [--project <label>] [--dates day-first|month-first] [--save yes]",
  {
    schema: z.string(),
    file: z.string(),
    project: z.string().optional(),
    dates: z.enum(["day-first", "month-first"]).optional(),
    save: z.literal("yes").optional(),
  },
);

class Undo extends Error {}

function report(problems: Problem[]) {
  for (const p of problems.slice(0, 50))
    console.log(`  Row ${p.line}: ${p.column ?? "the row"} ${p.message}`);
  if (problems.length > 50) console.log(`  and ${problems.length - 50} more`);
}

run(async () => {
  if (process.env.GITHUB_ACTIONS) throw new Error("Not in GitHub Actions: the file is private.");
  // Excel's plain "CSV" is not UTF-8 and would spoil names such as "Zoé".
  const csv = new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(options.file));
  const file = readStudents(csv, {
    dates: options.dates ?? null,
    today: new Date().toISOString().slice(0, 10),
  });
  const sql = connect(databaseUrl(options.project));
  try {
    await sql
      .begin(async (tx) => {
        const result = await importStudents(tx, options.schema, file.rows);
        const problems = [...file.problems, ...result.problems].sort((a, b) => a.line - b.line);
        console.log(`${file.rows.length} students in the file, academic year ${result.year}.`);
        if (problems.length > 0) {
          report(problems);
          process.exitCode = 1;
          console.log("Nothing was saved. Correct the file and run it again.");
          throw new Undo();
        }
        for (const [name, count] of result.perClass) console.log(`  ${name}: ${count}`);
        console.log(`  New guardians: ${result.guardians}`);
        if (!options.save) {
          console.log("The file is fine. Nothing was saved yet: add --save yes to save it.");
          throw new Undo();
        }
      })
      .then(() => console.log("Saved."));
  } catch (error) {
    if (!(error instanceof Undo)) throw error;
  } finally {
    await sql.end();
  }
});
