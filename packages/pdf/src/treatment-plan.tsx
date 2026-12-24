import { formatDate } from "@corex/core/dates";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { DocumentFooter } from "./document-footer";
import { docStyles } from "./invoice";
import { Letterhead, type LetterheadData } from "./letterhead";
import { pdfColors } from "./theme";

export type TreatmentPlanPdfData = {
  org: LetterheadData;
  timezone: string;
  offeredAt: string;
  patient: { name: string; detail: string };
  doctor: string;
  /** Amounts are written out, in one currency. */
  rows: { name: string; note?: string | null; quantity: number; unit: string; total: string }[];
  total: string;
  /** How it is paid, once that is agreed. */
  payments: { when: string; amount: string }[];
  payNote?: string | null;
  generatedAt: Date;
};

const col = {
  name: { flex: 4 },
  quantity: { flex: 1.2, textAlign: "right" },
  money: { flex: 1.6, textAlign: "right" },
} as const;

/** The offer: what the treatment is, what it costs, and a line to sign for "yes" (CLN-19). */
export function TreatmentPlanDocument({ data }: { data: TreatmentPlanPdfData }) {
  return (
    <Document title={`Treatment plan: ${data.patient.name}`} author={data.org.orgName}>
      <Page size="A4" style={docStyles.page}>
        <Letterhead data={data.org} />
        <View style={docStyles.row}>
          <Text style={docStyles.title}>Treatment plan</Text>
          <Text>{formatDate(data.offeredAt, data.timezone)}</Text>
        </View>
        <View style={[docStyles.row, { marginTop: 14 }]}>
          <View>
            <Text style={docStyles.label}>Patient</Text>
            <Text style={[docStyles.bold, { fontSize: 12 }]}>{data.patient.name}</Text>
            <Text style={{ marginTop: 2, color: pdfColors.muted }}>{data.patient.detail}</Text>
          </View>
          <View>
            <Text style={docStyles.label}>Made by</Text>
            <Text>{data.doctor}</Text>
          </View>
        </View>
        <View style={[docStyles.tableHead, { marginTop: 20 }]}>
          <Text style={col.name}>Treatment</Text>
          <Text style={col.quantity}>Times</Text>
          <Text style={col.money}>Price each</Text>
          <Text style={col.money}>Total</Text>
        </View>
        {data.rows.map((r, i) => (
          <View key={`${i} ${r.name}`} style={docStyles.tableRow} wrap={false}>
            <View style={col.name}>
              <Text>{r.name}</Text>
              {r.note ? <Text style={{ color: pdfColors.muted }}>{r.note}</Text> : null}
            </View>
            <Text style={col.quantity}>{r.quantity}</Text>
            <Text style={col.money}>{r.unit}</Text>
            <Text style={col.money}>{r.total}</Text>
          </View>
        ))}
        <View style={[docStyles.row, { marginTop: 10 }]}>
          <Text style={[docStyles.bold, { fontSize: 12 }]}>Total</Text>
          <Text style={[docStyles.bold, { fontSize: 12 }]}>{data.total}</Text>
        </View>
        {data.payments.length || data.payNote ? (
          <View style={{ marginTop: 20 }} wrap={false}>
            <Text style={docStyles.label}>How it is paid</Text>
            {data.payNote ? <Text style={{ marginTop: 2 }}>{data.payNote}</Text> : null}
            {data.payments.map((p) => (
              <View key={p.when} style={[docStyles.row, { marginTop: 4 }]}>
                <Text>{p.when}</Text>
                <Text>{p.amount}</Text>
              </View>
            ))}
          </View>
        ) : null}
        <Text style={{ marginTop: 22, lineHeight: 1.5, color: pdfColors.muted }}>
          The prices are the ones of the day of this offer. Nothing is billed before the patient
          says yes.
        </Text>
        <View style={[docStyles.row, { marginTop: 56 }]} wrap={false}>
          {["Patient or family, for yes", data.doctor].map((who) => (
            <View
              key={who}
              style={{
                width: 210,
                borderTopWidth: 1,
                borderTopColor: pdfColors.ink,
                paddingTop: 6,
              }}
            >
              <Text style={docStyles.bold}>{who}</Text>
              <Text style={{ color: pdfColors.muted, marginTop: 2 }}>Signature and date</Text>
            </View>
          ))}
        </View>
        <DocumentFooter
          documentLabel="Treatment plan"
          generatedAt={data.generatedAt}
          timezone={data.timezone}
        />
      </Page>
    </Document>
  );
}
