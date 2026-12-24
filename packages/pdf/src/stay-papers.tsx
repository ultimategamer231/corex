import { formatDate, formatDateTime } from "@corex/core/dates";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { DocumentFooter } from "./document-footer";
import { docStyles } from "./invoice";
import { Letterhead, type LetterheadData } from "./letterhead";
import { pdfColors } from "./theme";

type Patient = { name: string; detail: string; allergies?: string | null };

export type StaySummaryPdfData = {
  org: LetterheadData;
  timezone: string;
  patient: Patient;
  ward: string;
  cameAt: string;
  /** Empty while the patient is still in the bed. */
  leftAt: string | null;
  whatItWas: string;
  whatWasDone: string;
  atHome: string | null;
  medicines: { name: string; use: string; note?: string | null }[];
  /** "2 January 2027, Dr. Kollie". */
  comeBack: string | null;
  doctor: string;
  signedAt: string;
  /** From the second version on: what was wrong before. */
  correction: string | null;
  generatedAt: Date;
};

function PatientBlock({ patient }: { patient: Patient }) {
  return (
    <View style={{ marginTop: 14 }}>
      <Text style={docStyles.label}>Patient</Text>
      <Text style={[docStyles.bold, { fontSize: 12 }]}>{patient.name}</Text>
      <Text style={{ marginTop: 2, color: pdfColors.muted }}>{patient.detail}</Text>
      {patient.allergies ? (
        <Text style={[docStyles.bold, { marginTop: 4, color: pdfColors.danger }]}>
          Allergies: {patient.allergies}
        </Text>
      ) : null}
    </View>
  );
}

function Part({ label, children }: { label: string; children: string }) {
  return (
    <View style={{ marginTop: 14 }}>
      <Text style={docStyles.label}>{label}</Text>
      <Text style={{ marginTop: 2, fontSize: 11, lineHeight: 1.5 }}>{children}</Text>
    </View>
  );
}

function SignLine({ name, detail }: { name: string; detail: string }) {
  return (
    <View style={{ width: 220 }} wrap={false}>
      <View style={{ borderTopWidth: 1, borderTopColor: pdfColors.ink, paddingTop: 6 }}>
        <Text style={docStyles.bold}>{name}</Text>
        <Text style={{ color: pdfColors.muted, marginTop: 2 }}>{detail}</Text>
      </View>
    </View>
  );
}

/** What the patient takes home after a stay in the ward, in plain words. */
export function StaySummaryDocument({ data }: { data: StaySummaryPdfData }) {
  return (
    <Document title={`Summary: ${data.patient.name}`} author={data.org.orgName}>
      <Page size="A4" style={docStyles.page}>
        <Letterhead data={data.org} />
        <View style={docStyles.row}>
          <Text style={docStyles.title}>Summary of the stay</Text>
          <Text>{formatDate(data.signedAt, data.timezone)}</Text>
        </View>
        <PatientBlock patient={data.patient} />
        <Text style={{ marginTop: 6 }}>
          {data.ward}, from {formatDate(data.cameAt, data.timezone)}
          {data.leftAt ? ` to ${formatDate(data.leftAt, data.timezone)}` : ""}
        </Text>
        {data.correction ? (
          <Text style={[docStyles.bold, { marginTop: 8 }]}>
            This paper replaces an earlier one: {data.correction}
          </Text>
        ) : null}
        <Part label="What it was">{data.whatItWas}</Part>
        <Part label="What was done">{data.whatWasDone}</Part>
        {data.medicines.length ? (
          <View style={{ marginTop: 14 }}>
            <Text style={docStyles.label}>Medicines at home</Text>
            {data.medicines.map((m) => (
              <View key={m.name + m.use} style={{ marginTop: 5 }} wrap={false}>
                <Text style={[docStyles.bold, { fontSize: 11 }]}>{m.name}</Text>
                <Text>{m.use}</Text>
                {m.note ? <Text style={{ color: pdfColors.muted }}>{m.note}</Text> : null}
              </View>
            ))}
          </View>
        ) : null}
        {data.atHome ? <Part label="At home">{data.atHome}</Part> : null}
        {data.comeBack ? <Part label="Come back">{data.comeBack}</Part> : null}
        <View style={{ marginTop: 56 }}>
          <SignLine name={data.doctor} detail="Signature and stamp" />
        </View>
        <DocumentFooter
          documentLabel="Summary of the stay"
          generatedAt={data.generatedAt}
          timezone={data.timezone}
        />
      </Page>
    </Document>
  );
}

export type AgainstAdvicePdfData = {
  org: LetterheadData;
  timezone: string;
  patient: Patient;
  ward: string;
  doctor: string;
  generatedAt: Date;
};

/** A form to sign by hand when somebody leaves although the doctor advises to stay. */
export function AgainstAdviceDocument({ data }: { data: AgainstAdvicePdfData }) {
  return (
    <Document title={`Leaving against advice: ${data.patient.name}`} author={data.org.orgName}>
      <Page size="A4" style={docStyles.page}>
        <Letterhead data={data.org} />
        <View style={docStyles.row}>
          <Text style={docStyles.title}>Leaving against medical advice</Text>
          <Text>{formatDateTime(data.generatedAt, data.timezone)}</Text>
        </View>
        <PatientBlock patient={{ ...data.patient, allergies: null }} />
        <Text style={{ marginTop: 6 }}>
          {data.ward}, {data.doctor}
        </Text>
        <Text style={{ marginTop: 22, fontSize: 11, lineHeight: 1.6 }}>
          I want to leave {data.org.orgName} now, although the doctor advises me to stay.
        </Text>
        <Text style={{ marginTop: 10, fontSize: 11, lineHeight: 1.6 }}>
          The doctor told me why I should stay and what can happen when I leave now. I could ask my
          questions and I understood the answers. I know that I can come back at any time.
        </Text>
        <View style={{ marginTop: 22 }}>
          <Text style={docStyles.label}>What can happen, in the words of the doctor</Text>
          {[0, 1, 2].map((line) => (
            <View
              key={line}
              style={{ height: 26, borderBottomWidth: 1, borderBottomColor: pdfColors.border }}
            />
          ))}
        </View>
        <View style={{ marginTop: 64, flexDirection: "row", justifyContent: "space-between" }}>
          <SignLine name="Patient or family" detail="Name, signature or thumbprint" />
          <SignLine name="Date and time" detail=" " />
        </View>
        <View style={{ marginTop: 52, flexDirection: "row", justifyContent: "space-between" }}>
          <SignLine name="Doctor or nurse" detail="Name and signature" />
          <SignLine name="Witness" detail="Name and signature" />
        </View>
        <DocumentFooter
          documentLabel="Leaving against medical advice"
          generatedAt={data.generatedAt}
          timezone={data.timezone}
        />
      </Page>
    </Document>
  );
}
