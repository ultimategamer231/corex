import { Document, Page, Text, View } from "@react-pdf/renderer";
import { DocumentFooter } from "./document-footer";
import { docStyles } from "./invoice";
import { Letterhead, type LetterheadData } from "./letterhead";
import { pdfColors } from "./theme";

export type StatementsPdfData = {
  org: LetterheadData;
  timezone: string;
  /** "1 January to 23 December 2026" */
  period: string;
  /** "Liberian dollars", "US dollars" */
  columns: string[];
  members: {
    name: string;
    number: string;
    /** Amounts already written out, one for each column. */
    rows: { type: string; amounts: string[] }[];
    total: string[];
    notes: string[];
  }[];
  /** Printed under the line for the signature. */
  signer: { name: string | null; detail: string };
  generatedAt: Date;
};

/** What each member gave between two dates, one page for each. */
export function StatementsDocument({ data }: { data: StatementsPdfData }) {
  const cells = (label: string, amounts: string[], strong = false) => (
    <>
      <Text style={[{ flex: 2 }, strong ? docStyles.bold : {}]}>{label}</Text>
      {amounts.map((amount, i) => (
        <Text
          key={i}
          style={[
            { flex: 1.4, textAlign: "right" },
            strong ? docStyles.bold : {},
            amount === "none" ? { color: pdfColors.muted } : {},
          ]}
        >
          {amount}
        </Text>
      ))}
    </>
  );
  return (
    <Document title="Giving statements" author={data.org.orgName}>
      {data.members.map((m) => (
        <Page key={m.number} size="A4" style={[docStyles.page, { fontSize: 11 }]}>
          <Letterhead data={data.org} />
          <View style={docStyles.row}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={[docStyles.bold, { fontSize: 13 }]}>{m.name}</Text>
              <Text style={{ color: pdfColors.muted, marginTop: 4 }}>Member {m.number}</Text>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={docStyles.title}>Giving statement</Text>
              <Text style={{ color: pdfColors.muted, marginTop: 4 }}>{data.period}</Text>
            </View>
          </View>
          <View style={[docStyles.tableHead, { fontSize: 10 }]}>{cells("Type", data.columns)}</View>
          {m.rows.map((r) => (
            <View key={r.type} style={docStyles.tableRow} wrap={false}>
              {cells(r.type, r.amounts)}
            </View>
          ))}
          <View
            style={[
              docStyles.tableRow,
              { borderTopWidth: 1, borderColor: pdfColors.ink, fontSize: 12, paddingVertical: 9 },
            ]}
          >
            {cells("Total given", m.total, true)}
          </View>
          <View style={{ marginTop: 16 }}>
            {m.notes.map((note) => (
              <Text key={note} style={{ lineHeight: 1.45 }}>
                {note}
              </Text>
            ))}
          </View>
          <View style={{ marginTop: 56, width: 230, alignItems: "center" }} wrap={false}>
            <View style={{ width: 230, borderTopWidth: 1, borderColor: pdfColors.ink }} />
            {data.signer.name ? (
              <Text style={[docStyles.bold, { marginTop: 7 }]}>{data.signer.name}</Text>
            ) : null}
            <Text style={{ color: pdfColors.muted, marginTop: 4 }}>{data.signer.detail}</Text>
          </View>
          <DocumentFooter
            documentLabel={`Giving statement ${m.number}`}
            generatedAt={data.generatedAt}
            timezone={data.timezone}
          />
        </Page>
      ))}
    </Document>
  );
}
