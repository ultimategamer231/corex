import { formatDate, formatDateTime } from "@corex/core/dates";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { DocumentFooter } from "./document-footer";
import { docStyles } from "./invoice";
import { Letterhead, type LetterheadData } from "./letterhead";
import { pdfColors } from "./theme";

export type LabResultPdfData = {
  org: LetterheadData;
  timezone: string;
  test: string;
  patient: { name: string; detail: string };
  doctor: string;
  askedAt: string;
  sampleAt?: string | null;
  sentAt: string;
  sentBy: string;
  rows: { name: string; value: string; normal: string; flag: string | null }[];
  note?: string | null;
  /** Set when this result replaces an earlier one. */
  correction?: { version: number; reason: string } | null;
  generatedAt: Date;
};

const col = { name: { flex: 3 }, value: { flex: 3 }, normal: { flex: 2 }, flag: { flex: 1.2 } };

/** The built-in font has no raised digits above three: "x10⁹/L" is printed as "x10^9/L". */
const plain = (text: string) =>
  text.replace(/[⁰⁴-⁹]+/g, (s) => `^${[...s].map((c) => "⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(c)).join("")}`);

/** A lab result on the center's paper, with the normal values next to what was found. */
export function LabResultDocument({ data }: { data: LabResultPdfData }) {
  const facts = [
    ["Asked by", data.doctor],
    ["Asked", formatDate(data.askedAt, data.timezone)],
    ...(data.sampleAt ? [["Sample taken", formatDateTime(data.sampleAt, data.timezone)]] : []),
    ["Result", formatDateTime(data.sentAt, data.timezone)],
  ];
  return (
    <Document title={`Lab result: ${data.patient.name}`} author={data.org.orgName}>
      <Page size="A4" style={docStyles.page}>
        <Letterhead data={data.org} />
        <Text style={docStyles.title}>Lab result</Text>
        <View style={{ marginTop: 14 }}>
          <Text style={docStyles.label}>Patient</Text>
          <Text style={[docStyles.bold, { fontSize: 12 }]}>{data.patient.name}</Text>
          <Text style={{ marginTop: 2, color: pdfColors.muted }}>{data.patient.detail}</Text>
        </View>
        <View style={[docStyles.row, { marginTop: 14 }]}>
          {facts.map(([label, value]) => (
            <View key={label}>
              <Text style={docStyles.label}>{label}</Text>
              <Text>{value}</Text>
            </View>
          ))}
        </View>
        {data.correction ? (
          <Text style={[docStyles.bold, { marginTop: 14, color: pdfColors.danger }]}>
            Corrected result (version {data.correction.version}): {data.correction.reason}. Earlier
            papers for this test no longer count.
          </Text>
        ) : null}
        <Text style={[docStyles.bold, { marginTop: 20, fontSize: 13 }]}>{data.test}</Text>
        <View style={[docStyles.tableHead, { marginTop: 8 }]}>
          <Text style={col.name}>Test</Text>
          <Text style={col.value}>Found</Text>
          <Text style={col.normal}>Normal</Text>
          <Text style={col.flag}> </Text>
        </View>
        {data.rows.map((r) => (
          <View key={r.name} style={docStyles.tableRow} wrap={false}>
            <Text style={col.name}>{plain(r.name)}</Text>
            <Text style={[col.value, ...(r.flag ? [docStyles.bold] : [])]}>{plain(r.value)}</Text>
            <Text style={[col.normal, { color: pdfColors.muted }]}>{plain(r.normal)}</Text>
            <Text style={[col.flag, docStyles.bold, { color: pdfColors.danger }]}>
              {r.flag ?? ""}
            </Text>
          </View>
        ))}
        {data.note ? (
          <View style={{ marginTop: 18 }} wrap={false}>
            <Text style={docStyles.label}>Note from the lab</Text>
            <Text style={{ lineHeight: 1.5 }}>{plain(data.note)}</Text>
          </View>
        ) : null}
        <View style={{ marginTop: 56, width: 220 }} wrap={false}>
          <View style={{ borderTopWidth: 1, borderTopColor: pdfColors.ink, paddingTop: 6 }}>
            <Text style={docStyles.bold}>{data.sentBy}</Text>
            <Text style={{ color: pdfColors.muted, marginTop: 2 }}>Signature and stamp</Text>
          </View>
        </View>
        <DocumentFooter
          documentLabel="Lab result"
          generatedAt={data.generatedAt}
          timezone={data.timezone}
        />
      </Page>
    </Document>
  );
}
