import { Document, Page, Text, View } from "@react-pdf/renderer";
import { DocumentFooter } from "./document-footer";
import { docStyles } from "./invoice";
import { Letterhead, type LetterheadData } from "./letterhead";
import { pdfColors, pdfFonts } from "./theme";

export type ReportCardPdfData = {
  org: LetterheadData;
  timezone: string;
  /** Document reference, for example "RC-SC-2026-0001-S1". */
  documentNumber: string;
  student: { name: string; studentNumber: string; gradeSection: string; year: string };
  classTeacher?: string | null;
  /** "Semester 1" or "Semester 1, Period 2". */
  period: string;
  /** Column headings, for example Period 1 ... Semester exam. */
  columns: string[];
  rows: { subject: string; scores: (string | null)[]; average: string; passed: boolean | null }[];
  overallAverage: string;
  passMark: number;
  /** "Passed all 9 subjects"; left out while there are no grades. */
  result?: string | null;
  /** Shown only when the school turns ranking on. */
  rank?: string | null;
  attendance: { present: number; absent: number; late: number; excused: number };
  /** A box with an empty remark is printed blank, to write in by hand. */
  remarks: { title: string; text?: string | null }[];
  /** Who signs, for example "Class teacher". */
  signatures: string[];
  generatedAt: Date;
};

const box = { borderRadius: 6, padding: 10 } as const;

/** Report card per marking period or semester (SPEC.md 7.4, SCH-08). */
export function ReportCardDocument({ data }: { data: ReportCardPdfData }) {
  const width = `${Math.max(8, Math.floor(56 / (data.columns.length + 1)))}%`;
  const cell = { width, textAlign: "right" as const };
  const { present, absent, late, excused } = data.attendance;
  const days = present + absent + late + excused;
  const info: [string, string][] = [
    ["Student", data.student.name],
    ["Class", data.student.gradeSection],
    ["Student number", data.student.studentNumber],
    ["Class teacher", data.classTeacher ?? "-"],
    ["Days in school", days > 0 ? `${present + late} of ${days}` : "-"],
    ["Pass mark", String(data.passMark)],
  ];
  const failed = data.rows.some((r) => r.passed === false);
  return (
    <Document title={`Report card ${data.documentNumber}`} author={data.org.orgName}>
      <Page size="A4" style={docStyles.page}>
        <Letterhead data={data.org} />
        <View
          style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" }}
        >
          <Text style={docStyles.title}>Report card</Text>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={docStyles.value}>
              {data.student.year}, {data.period}
            </Text>
            <Text style={docStyles.label}>{data.documentNumber}</Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", marginTop: 14 }}>
          <View
            style={{
              width: 64,
              height: 76,
              marginRight: 14,
              borderRadius: 6,
              backgroundColor: pdfColors.tint,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 8, color: pdfColors.primaryDark }}>Photo</Text>
          </View>
          <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap" }}>
            {info.map(([label, value]) => (
              <View key={label} style={{ width: "33.33%", paddingRight: 8, marginBottom: 10 }}>
                <Text style={docStyles.label}>{label}</Text>
                <Text style={[docStyles.value, docStyles.bold]}>{value}</Text>
              </View>
            ))}
          </View>
        </View>
        <View style={docStyles.tableHead} wrap={false}>
          <Text style={{ width: "44%" }}>Subject</Text>
          {data.columns.map((c) => (
            <Text key={c} style={cell}>
              {c}
            </Text>
          ))}
          <Text style={cell}>Average</Text>
        </View>
        {data.rows.map((r) => (
          <View key={r.subject} style={docStyles.tableRow} wrap={false}>
            <Text style={{ width: "44%" }}>{r.subject}</Text>
            {r.scores.map((s, i) => (
              <Text key={data.columns[i] ?? i} style={cell}>
                {s ?? "-"}
              </Text>
            ))}
            <Text
              style={[cell, docStyles.bold, r.passed === false ? { color: pdfColors.danger } : {}]}
            >
              {r.average}
              {r.passed === false ? " *" : ""}
            </Text>
          </View>
        ))}
        {failed ? (
          <Text style={{ marginTop: 6, fontSize: 8, color: pdfColors.muted }}>
            * Below the pass mark of {data.passMark}.
          </Text>
        ) : null}
        <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }} wrap={false}>
          <View style={[box, { flex: 1, backgroundColor: pdfColors.primary, color: "#FFFFFF" }]}>
            <Text style={{ fontSize: 8.5 }}>Overall average</Text>
            <Text style={{ fontFamily: pdfFonts.bold, fontSize: 18, marginTop: 4 }}>
              {data.overallAverage}
            </Text>
          </View>
          {data.result ? (
            <View style={[box, { flex: 1.4, backgroundColor: pdfColors.tint }]}>
              <Text style={docStyles.label}>Result</Text>
              <Text
                style={{
                  fontFamily: pdfFonts.bold,
                  fontSize: 13,
                  marginTop: 4,
                  color: pdfColors.primaryDark,
                }}
              >
                {data.result}
              </Text>
            </View>
          ) : null}
          {data.rank ? (
            <View style={[box, { flex: 0.9, borderWidth: 1, borderColor: pdfColors.border }]}>
              <Text style={docStyles.label}>Rank in class</Text>
              <Text style={{ fontFamily: pdfFonts.bold, fontSize: 13, marginTop: 4 }}>
                {data.rank}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={{ marginTop: 8, fontSize: 8.5, color: pdfColors.muted }}>
          Attendance: present {present}, late {late}, absent {absent}, excused {excused}.
        </Text>
        {data.remarks.map((r) => (
          <View
            key={r.title}
            style={[
              box,
              { marginTop: 10, minHeight: 48, borderWidth: 1, borderColor: pdfColors.border },
            ]}
            wrap={false}
          >
            <Text
              style={{ fontFamily: pdfFonts.bold, fontSize: 8.5, color: pdfColors.primaryDark }}
            >
              {r.title}
            </Text>
            {r.text ? <Text style={{ marginTop: 4, lineHeight: 1.4 }}>{r.text}</Text> : null}
          </View>
        ))}
        <View style={{ flexDirection: "row", gap: 24, marginTop: 34 }} wrap={false}>
          {data.signatures.map((s) => (
            <View
              key={s}
              style={{ flex: 1, borderTopWidth: 1, borderTopColor: pdfColors.ink, paddingTop: 4 }}
            >
              <Text style={docStyles.label}>{s}</Text>
            </View>
          ))}
        </View>
        <DocumentFooter
          documentLabel={`Report card ${data.documentNumber}`}
          generatedAt={data.generatedAt}
          timezone={data.timezone}
        />
      </Page>
    </Document>
  );
}
