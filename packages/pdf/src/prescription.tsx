import { formatDate } from "@corex/core/dates";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { DocumentFooter } from "./document-footer";
import { docStyles } from "./invoice";
import { Letterhead, type LetterheadData } from "./letterhead";
import { pdfColors } from "./theme";

export type PrescriptionPdfData = {
  org: LetterheadData;
  timezone: string;
  writtenAt: string;
  patient: { name: string; detail: string; allergies?: string | null };
  medicines: { name: string; use: string; note?: string | null }[];
  doctor: string;
  generatedAt: Date;
};

/** The medicines of one visit on the center's paper, for any pharmacy. */
export function PrescriptionDocument({ data }: { data: PrescriptionPdfData }) {
  return (
    <Document title={`Prescription: ${data.patient.name}`} author={data.org.orgName}>
      <Page size="A5" style={docStyles.page}>
        <Letterhead data={data.org} />
        <View style={docStyles.row}>
          <Text style={docStyles.title}>Prescription</Text>
          <Text>{formatDate(data.writtenAt, data.timezone)}</Text>
        </View>
        <View style={{ marginTop: 12 }}>
          <Text style={docStyles.label}>Patient</Text>
          <Text style={[docStyles.bold, { fontSize: 12 }]}>{data.patient.name}</Text>
          <Text style={{ marginTop: 2, color: pdfColors.muted }}>{data.patient.detail}</Text>
          {data.patient.allergies ? (
            <Text style={[docStyles.bold, { marginTop: 4, color: pdfColors.danger }]}>
              Allergies: {data.patient.allergies}
            </Text>
          ) : null}
        </View>
        <View style={{ marginTop: 14, borderTopWidth: 1, borderTopColor: pdfColors.border }}>
          {data.medicines.map((m, i) => (
            <View
              key={m.name}
              wrap={false}
              style={{
                flexDirection: "row",
                gap: 8,
                paddingVertical: 8,
                borderBottomWidth: 1,
                borderBottomColor: pdfColors.border,
              }}
            >
              <Text style={[docStyles.bold, { width: 16 }]}>{i + 1}.</Text>
              <View style={{ flex: 1 }}>
                <Text style={[docStyles.bold, { fontSize: 11 }]}>{m.name}</Text>
                <Text style={{ marginTop: 2 }}>{m.use}</Text>
                {m.note ? (
                  <Text style={{ marginTop: 2, color: pdfColors.muted }}>{m.note}</Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>
        <View style={{ marginTop: 44, width: 200 }} wrap={false}>
          <View style={{ borderTopWidth: 1, borderTopColor: pdfColors.ink, paddingTop: 6 }}>
            <Text style={docStyles.bold}>{data.doctor}</Text>
            <Text style={{ color: pdfColors.muted, marginTop: 2 }}>Signature and stamp</Text>
          </View>
        </View>
        <DocumentFooter
          documentLabel="Prescription"
          generatedAt={data.generatedAt}
          timezone={data.timezone}
        />
      </Page>
    </Document>
  );
}
