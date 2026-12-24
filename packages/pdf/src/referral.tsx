import { formatDate } from "@corex/core/dates";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { DocumentFooter } from "./document-footer";
import { docStyles } from "./invoice";
import { Letterhead, type LetterheadData } from "./letterhead";
import { pdfColors } from "./theme";

export type ReferralPdfData = {
  org: LetterheadData;
  timezone: string;
  writtenAt: string;
  /** The department or hospital the patient goes to. */
  to: string;
  patient: { name: string; detail: string; allergies?: string | null };
  letter: string;
  doctor: string;
  generatedAt: Date;
};

/** A doctor's letter to another department or hospital, on the center's paper. */
export function ReferralDocument({ data }: { data: ReferralPdfData }) {
  return (
    <Document title={`Referral: ${data.patient.name}`} author={data.org.orgName}>
      <Page size="A4" style={docStyles.page}>
        <Letterhead data={data.org} />
        <View style={docStyles.row}>
          <Text style={docStyles.title}>Referral</Text>
          <Text>{formatDate(data.writtenAt, data.timezone)}</Text>
        </View>
        <View style={{ marginTop: 18 }}>
          <Text style={docStyles.label}>To</Text>
          <Text style={[docStyles.bold, { fontSize: 12 }]}>{data.to}</Text>
        </View>
        <View style={{ marginTop: 14 }}>
          <Text style={docStyles.label}>Patient</Text>
          <Text style={[docStyles.bold, { fontSize: 12 }]}>{data.patient.name}</Text>
          <Text style={{ marginTop: 2, color: pdfColors.muted }}>{data.patient.detail}</Text>
          {data.patient.allergies ? (
            <Text style={[docStyles.bold, { marginTop: 4, color: pdfColors.danger }]}>
              Allergies: {data.patient.allergies}
            </Text>
          ) : null}
        </View>
        <Text style={{ marginTop: 20, fontSize: 11, lineHeight: 1.6 }}>{data.letter}</Text>
        <View style={{ marginTop: 56, width: 220 }} wrap={false}>
          <View style={{ borderTopWidth: 1, borderTopColor: pdfColors.ink, paddingTop: 6 }}>
            <Text style={docStyles.bold}>{data.doctor}</Text>
            <Text style={{ color: pdfColors.muted, marginTop: 2 }}>Signature and stamp</Text>
          </View>
        </View>
        <DocumentFooter
          documentLabel="Referral"
          generatedAt={data.generatedAt}
          timezone={data.timezone}
        />
      </Page>
    </Document>
  );
}
