import { Document, Image, Page, Path, Svg, Text, View } from "@react-pdf/renderer";
import { pdfColors, pdfFonts } from "./theme";

export type CertificatePdfData = {
  church: string;
  logoSrc?: string | null;
  /** "Certificate of Baptism" */
  title: string;
  name: string;
  /** What stands under the name. */
  sentence: string;
  /** "BAP-2026-0021" */
  number: string;
  /** The QR code as one path in a square of `size` units. */
  qr: { size: number; path: string };
  signatures: { name: string; detail: string }[];
};

const bold = { fontFamily: pdfFonts.bold } as const;
/** A sentence longer than this gets a wider line and smaller letters. */
const long = 200;
/** Long names (two people who marry) get smaller letters and keep to two lines. */
const nameSize = (length: number) =>
  length < 26 ? 40 : length < 44 ? 32 : length < 70 ? 25 : length < 130 ? 18 : 14;
// Words stay whole: a name is never broken at the end of a line.
const whole = (word: string) => [word];

function Signature({ name, detail }: { name: string; detail: string }) {
  return (
    <View style={{ width: 210, alignItems: "center" }}>
      <View
        style={{ width: 210, height: 38, borderBottomWidth: 1, borderBottomColor: pdfColors.ink }}
      />
      <Text style={[bold, { fontSize: 12, marginTop: 7, textAlign: "center" }]}>{name}</Text>
      <Text style={{ fontSize: 10, color: pdfColors.muted, marginTop: 3 }}>{detail}</Text>
    </View>
  );
}

/** One certificate on an A4 page on its side, with room for the signatures by hand. */
export function CertificateDocument({ data }: { data: CertificatePdfData }) {
  const [first, second] = data.signatures;
  return (
    <Document title={`${data.title} ${data.number}`} author={data.church}>
      <Page
        size="A4"
        orientation="landscape"
        style={{ padding: 26, fontFamily: pdfFonts.body, color: pdfColors.ink }}
      >
        <View
          style={{
            flex: 1,
            borderWidth: 2,
            borderColor: pdfColors.primary,
            paddingVertical: 32,
            paddingHorizontal: 48,
            alignItems: "center",
          }}
        >
          {/* react-pdf Image, not an HTML img: the church's name follows as text. */}
          {data.logoSrc ? (
            // eslint-disable-next-line jsx-a11y/alt-text
            <Image
              src={data.logoSrc}
              style={{ width: 52, height: 52, objectFit: "contain", marginBottom: 10 }}
            />
          ) : null}
          <Text style={[bold, { fontSize: 18, color: pdfColors.primary, textAlign: "center" }]}>
            {data.church}
          </Text>
          <Text style={[bold, { fontSize: 34, marginTop: 20, textAlign: "center" }]}>
            {data.title}
          </Text>
          <Text style={{ fontSize: 14, marginTop: 24, color: pdfColors.muted }}>
            This certifies that
          </Text>
          <Text
            hyphenationCallback={whole}
            style={[
              bold,
              {
                fontSize: nameSize(data.name.length),
                lineHeight: 1.15,
                marginTop: 14,
                color: pdfColors.primaryDark,
                textAlign: "center",
              },
            ]}
          >
            {data.name}
          </Text>
          <Text
            hyphenationCallback={whole}
            style={{
              width: data.sentence.length > long ? 620 : 530,
              fontSize: data.sentence.length > long ? 12 : 14,
              lineHeight: 1.55,
              marginTop: 16,
              textAlign: "center",
            }}
          >
            {data.sentence}
          </Text>
          <View
            style={{
              marginTop: "auto",
              width: "100%",
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "flex-end",
            }}
          >
            {first ? <Signature {...first} /> : <View style={{ width: 210 }} />}
            <View style={{ alignItems: "center" }}>
              <Svg
                viewBox={`0 0 ${data.qr.size} ${data.qr.size}`}
                style={{ width: 76, height: 76 }}
              >
                <Path d={data.qr.path} fill={pdfColors.ink} />
              </Svg>
              <Text style={{ fontSize: 9, color: pdfColors.muted, marginTop: 5 }}>
                {data.number}
              </Text>
            </View>
            {second ? <Signature {...second} /> : <View style={{ width: 210 }} />}
          </View>
        </View>
      </Page>
    </Document>
  );
}
