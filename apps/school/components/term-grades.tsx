import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { formatScore } from "@/lib/averages";
import type { TermReport } from "@/lib/highschool";

/** A student's published grades for a semester: one row per subject, one column per period. */
export function TermGrades({ report }: { report: TermReport }) {
  return (
    <TableScroll label={`${report.term.name} grades`}>
      <Table>
        <thead>
          <tr>
            <Th>Subject</Th>
            {report.periods.map((p) => (
              <Th key={p.id} className="text-right">
                {p.name}
              </Th>
            ))}
            <Th className="text-right">Average</Th>
          </tr>
        </thead>
        <tbody>
          {report.subjects.map((s) => (
            <tr key={s.sectionSubjectId}>
              <Td className="font-semibold">{s.subject}</Td>
              {report.periods.map((p) => (
                <Td key={p.id} className="text-right tabular-nums">
                  {formatScore(s.scores.get(p.id) ?? null)}
                </Td>
              ))}
              <Td
                className={`text-right font-semibold tabular-nums ${s.passed === false ? "text-danger" : ""}`}
              >
                {formatScore(s.average)}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </TableScroll>
  );
}
